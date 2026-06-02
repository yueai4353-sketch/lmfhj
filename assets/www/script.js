// 农历数据（1900-2100年）
const lunarInfo = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
    0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
    0x0a2e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252
];

// 获取农历年份的总天?
function lunarYearDays(year) {
    let sum = 348;
    for (let i = 0x8000; i > 0x8; i >>= 1) {
        sum += (lunarInfo[year - 1900] & i) ? 1 : 0;
    }
    return sum + leapDays(year);
}

// 获取农历年闰月的天数
function leapDays(year) {
    if (leapMonth(year)) {
        return (lunarInfo[year - 1900] & 0x10000) ? 30 : 29;
    }
    return 0;
}

// 获取农历年闰哪个?
function leapMonth(year) {
    return lunarInfo[year - 1900] & 0xf;
}

// 获取农历年月的天?
function monthDays(year, month) {
    return (lunarInfo[year - 1900] & (0x10000 >> month)) ? 30 : 29;
}

// 阴历计算函数
function getLunarDate(date) {
    const lunarMonths = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月'];
    const lunarDays = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
                       '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
                       '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
    
        const baseDate = new Date(1900, 0, 31);
    let offset = Math.floor((date - baseDate) / 86400000);
    
    let year = 1900;
    let daysInYear = 0;
    
    for (year = 1900; year < 2101 && offset > 0; year++) {
        daysInYear = lunarYearDays(year);
        offset -= daysInYear;
    }
    
    if (offset < 0) {
        offset += daysInYear;
        year--;
    }
    
    const leap = leapMonth(year);
    let isLeap = false;
    
    let month = 1;
    for (month = 1; month < 13 && offset > 0; month++) {
        if (leap > 0 && month === (leap + 1) && !isLeap) {
            --month;
            isLeap = true;
            daysInYear = leapDays(year);
        } else {
            daysInYear = monthDays(year, month);
        }
        
        if (isLeap && month === (leap + 1)) {
            isLeap = false;
        }
        
        offset -= daysInYear;
    }
    
    if (offset === 0 && leap > 0 && month === leap + 1) {
        if (isLeap) {
            isLeap = false;
        } else {
            isLeap = true;
            --month;
        }
    }
    
    if (offset < 0) {
        offset += daysInYear;
        --month;
    }
    
    const lunarMonth = month - 1;
    const lunarDay = offset;
    
    return `${lunarMonths[lunarMonth]}${lunarDays[lunarDay]}`;
}

// ========== 虚拟日历系统 ==========
const VirtualCalendar = {
    // 缓存配置（供同步方法使用）
    _cachedConfig: null,
    
    // 初始化缓存
    async initCache() {
        const record = await AppDB.virtualCalendar.get('config');
        if (record) {
            this._cachedConfig = {
                enabled: record.enabled,
                realDate: new Date(record.realDate),
                virtualDate: new Date(record.virtualDate),
                offset: record.offset
            };
        } else {
            this._cachedConfig = { enabled: false, realDate: null, virtualDate: null, offset: 0 };
        }
    },
    
    // 获取虚拟日期配置（异步）
    async getConfig() {
        const record = await AppDB.virtualCalendar.get('config');
        if (record) {
            this._cachedConfig = {
                enabled: record.enabled,
                realDate: new Date(record.realDate),
                virtualDate: new Date(record.virtualDate),
                offset: record.offset
            };
            return this._cachedConfig;
        }
        this._cachedConfig = { enabled: false, realDate: null, virtualDate: null, offset: 0 };
        return this._cachedConfig;
    },
    
    // 设置虚拟日期
    async setVirtualDate(virtualDate) {
        const realDate = new Date();
        const offset = virtualDate.getTime() - realDate.getTime();
        
        await AppDB.virtualCalendar.put({
            key: 'config',
            enabled: true,
            realDate: realDate.toISOString(),
            virtualDate: virtualDate.toISOString(),
            offset: offset
        });
        
        // 更新缓存
        this._cachedConfig = {
            enabled: true,
            realDate: realDate,
            virtualDate: virtualDate,
            offset: offset
        };
    },
    
    // 重置虚拟日历
    async reset() {
        await AppDB.virtualCalendar.delete('config');
        this._cachedConfig = { enabled: false, realDate: null, virtualDate: null, offset: 0 };
    },
    
    // 获取当前日期（同步版本，使用缓存）
    getCurrentDate() {
        const config = this._cachedConfig || { enabled: false, offset: 0 };
        if (config.enabled) {
            const now = new Date();
            return new Date(now.getTime() + config.offset);
        }
        return new Date();
    },
    
    // 获取当前日期（异步版本，刷新缓存）
    async getCurrentDateAsync() {
        const config = await this.getConfig();
        if (config.enabled) {
            const now = new Date();
            return new Date(now.getTime() + config.offset);
        }
        return new Date();
    }
};
window.VirtualCalendar = VirtualCalendar;

// 初始化虚拟日历缓存
AppDB.open().then(async () => {
    await VirtualCalendar.initCache();
    // 初始化国家日历管理器
    await CalendarCountryManager.init();
    CalendarCountryManager.updateLabel();
    // 用国家日期刷新日历和时间显示
    const _initNow = CalendarCountryManager.getTimezone()
        ? CalendarCountryManager.getCountryDate()
        : VirtualCalendar.getCurrentDate();
    currentCalendarYear = _initNow.getFullYear();
    currentCalendarMonth = _initNow.getMonth();
    updateTime();
    updateTodayDisplay();
    generateCalendar();
    // 显示虚拟时间提示
    if (VirtualCalendar._cachedConfig?.enabled) {
        const _rb = document.getElementById('calendar-reset-btn');
        const _bb = document.getElementById('calendar-virtual-banner');
        if (_rb) _rb.style.display = '';
        if (_bb) _bb.style.display = '';
    }
});

// ===== 国家日历数据 =====
const CALENDAR_COUNTRIES = {
    'CN': { name: '中国', flag: '🇨🇳', timezone: null, locale: 'zh-CN' },
    'US': { name: '美国', flag: '🇺🇸', timezone: 'America/New_York', locale: 'en-US' },
    'GB': { name: '英国', flag: '🇬🇧', timezone: 'Europe/London', locale: 'en-GB' },
    'JP': { name: '日本', flag: '🇯🇵', timezone: 'Asia/Tokyo', locale: 'ja-JP' },
    'KR': { name: '韩国', flag: '🇰🇷', timezone: 'Asia/Seoul', locale: 'ko-KR' },
    'FR': { name: '法国', flag: '🇫🇷', timezone: 'Europe/Paris', locale: 'fr-FR' },
    'DE': { name: '德国', flag: '🇩🇪', timezone: 'Europe/Berlin', locale: 'de-DE' },
    'RU': { name: '俄罗斯', flag: '🇷🇺', timezone: 'Europe/Moscow', locale: 'ru-RU' },
    'AU': { name: '澳大利亚', flag: '🇦🇺', timezone: 'Australia/Sydney', locale: 'en-AU' },
    'BR': { name: '巴西', flag: '🇧🇷', timezone: 'America/Sao_Paulo', locale: 'pt-BR' },
    'IN': { name: '印度', flag: '🇮🇳', timezone: 'Asia/Kolkata', locale: 'hi-IN' },
};

const HOLIDAY_DATA = {
    'international': [
        { month: 1, day: 1, name: '元旦' },
        { month: 2, day: 14, name: '情人节' },
        { month: 3, day: 8, name: '妇女节' },
        { month: 4, day: 1, name: '愚人节' },
        { month: 5, day: 1, name: '劳动节' },
        { month: 10, day: 31, name: '万圣节' },
        { month: 12, day: 24, name: '平安夜' },
        { month: 12, day: 25, name: '圣诞节' },
        { month: 12, day: 31, name: '跨年夜' },
    ],
    'CN': [
        { lunar: true, month: 1, day: 1, name: '春节' },
        { lunar: true, month: 1, day: 15, name: '元宵节' },
        { lunar: true, month: 5, day: 5, name: '端午节' },
        { lunar: true, month: 7, day: 7, name: '七夕' },
        { lunar: true, month: 8, day: 15, name: '中秋节' },
        { lunar: true, month: 9, day: 9, name: '重阳节' },
        { lunar: true, month: 12, day: 29, name: '除夕' },
        { month: 3, day: 12, name: '植树节' },
        { month: 5, day: 4, name: '青年节' },
        { month: 6, day: 1, name: '儿童节' },
        { month: 10, day: 1, name: '国庆节' },
    ],
    'US': [
        { month: 7, day: 4, name: '独立日' },
        { nthWeekday: true, month: 11, weekday: 4, nth: 4, name: '感恩节' },
        { nthWeekday: true, month: 1, weekday: 1, nth: 3, name: '马丁·路德·金日' },
        { nthWeekday: true, month: 2, weekday: 1, nth: 3, name: '总统日' },
        { nthWeekday: true, month: 9, weekday: 1, nth: 1, name: '劳动节' },
        { month: 11, day: 11, name: '退伍军人节' },
    ],
    'JP': [
        { month: 1, day: 1, name: '元日' },
        { month: 2, day: 11, name: '建国记念日' },
        { month: 3, day: 3, name: '女儿节' },
        { month: 5, day: 3, name: '宪法记念日' },
        { month: 5, day: 5, name: '儿童日' },
        { month: 7, day: 7, name: '七夕' },
        { month: 8, day: 11, name: '山之日' },
        { month: 11, day: 3, name: '文化之日' },
        { month: 11, day: 23, name: '勤劳感谢日' },
    ],
    'KR': [
        { lunar: true, month: 1, day: 1, name: '설날' },
        { month: 3, day: 1, name: '三一节' },
        { month: 5, day: 5, name: '儿童节' },
        { lunar: true, month: 4, day: 8, name: '释迦诞辰' },
        { month: 6, day: 6, name: '显忠日' },
        { month: 8, day: 15, name: '光复节' },
        { lunar: true, month: 8, day: 15, name: '秋夕' },
        { month: 10, day: 3, name: '开天节' },
        { month: 10, day: 9, name: '韩文日' },
    ],
    'GB': [
        { month: 4, day: 23, name: '圣乔治日' },
        { month: 11, day: 5, name: '篝火之夜' },
        { month: 12, day: 26, name: '节礼日' },
    ],
    'FR': [
        { month: 5, day: 8, name: '二战胜利日' },
        { month: 7, day: 14, name: '国庆日' },
        { month: 11, day: 11, name: '停战日' },
    ],
    'DE': [
        { month: 10, day: 3, name: '统一日' },
    ],
    'RU': [
        { month: 1, day: 7, name: '东正教圣诞' },
        { month: 2, day: 23, name: '祖国保卫者日' },
        { month: 5, day: 9, name: '胜利日' },
        { month: 6, day: 12, name: '俄罗斯日' },
    ],
    'AU': [
        { month: 1, day: 26, name: '澳大利亚日' },
        { month: 4, day: 25, name: '澳新军团日' },
    ],
    'BR': [
        { month: 9, day: 7, name: '独立日' },
        { month: 11, day: 15, name: '共和国日' },
    ],
    'IN': [
        { month: 1, day: 26, name: '共和国日' },
        { month: 8, day: 15, name: '独立日' },
        { month: 10, day: 2, name: '甘地诞辰' },
    ],
};

// ===== 国家日历管理器 =====
const CalendarCountryManager = {
    _country: null,
    _timezone: null,

    async init() {
        try {
            const record = await AppDB.appSettings.get('calendar_country');
            if (record && record.value) {
                this._country = record.value.code;
                this._timezone = record.value.timezone;
            }
        } catch (e) {
            console.warn('[CalendarCountryManager] init failed:', e);
        }
    },

    async setCountry(code) {
        const country = CALENDAR_COUNTRIES[code];
        if (!country || code === 'CN') {
            await AppDB.appSettings.delete('calendar_country');
            this._country = null;
            this._timezone = null;
        } else {
            await AppDB.appSettings.put({
                key: 'calendar_country',
                value: { code: code, timezone: country.timezone }
            });
            this._country = code;
            this._timezone = country.timezone;
        }
        // 刷新所有时间显示
        updateTime();
        updateTodayDisplay();
        // 更新日历到当前国家时间对应的月份
        const countryNow = this.getCountryDate();
        currentCalendarYear = countryNow.getFullYear();
        currentCalendarMonth = countryNow.getMonth();
        generateCalendar();
        // 更新选择器标签
        this.updateLabel();
    },

    getCountry() { return this._country || 'CN'; },
    getTimezone() { return this._timezone; },

    // 将真实/虚拟时间转为国家时区时间（用于显示）
    getCountryDate() {
        const baseDate = VirtualCalendar.getCurrentDate();
        if (!this._timezone) return baseDate;
        return this._convertToTimezone(baseDate, this._timezone);
    },

    // 反向转换：把用户在国家时区选择的日期转回本地时间
    reverseConvert(targetDate) {
        if (!this._timezone) return targetDate;
        const probe = new Date();
        const countryProbe = this._convertToTimezone(probe, this._timezone);
        const offsetMs = probe.getTime() - countryProbe.getTime();
        return new Date(targetDate.getTime() + offsetMs);
    },

    _convertToTimezone(date, tz) {
        try {
            const parts = new Intl.DateTimeFormat('en-US', {
                timeZone: tz,
                year: 'numeric', month: 'numeric', day: 'numeric',
                hour: 'numeric', minute: 'numeric', second: 'numeric',
                hour12: false
            }).formatToParts(date);
            const get = type => {
                const val = parts.find(p => p.type === type)?.value;
                return parseInt(val) || 0;
            };
            let h = get('hour');
            if (h === 24) h = 0; // 某些locale下24表示午夜
            return new Date(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
        } catch (e) {
            console.warn('[CalendarCountryManager] timezone convert failed:', e);
            return date;
        }
    },

    updateLabel() {
        const label = document.getElementById('calendar-country-label');
        if (!label) return;
        const code = this.getCountry();
        const country = CALENDAR_COUNTRIES[code];
        if (country) {
            label.textContent = `${country.flag} ${country.name}日历`;
        }
    }
};
window.CalendarCountryManager = CalendarCountryManager;

// 节日查询辅助函数
function getNthWeekday(year, month, weekday, nth) {
    let count = 0;
    for (let d = 1; d <= 31; d++) {
        const date = new Date(year, month, d);
        if (date.getMonth() !== month) break;
        if (date.getDay() === weekday) {
            count++;
            if (count === nth) return date;
        }
    }
    return null;
}

function getHolidayForDate(year, month, day, countryCode) {
    const holidays = [];
    // 1. 国际通用节日
    for (const h of (HOLIDAY_DATA.international || [])) {
        if (h.month === month + 1 && h.day === day) holidays.push(h.name);
    }
    // 2. 选中国家的节日
    for (const h of (HOLIDAY_DATA[countryCode] || [])) {
        if (h.lunar && typeof LunarCalendar !== 'undefined') {
            try {
                const solarDate = new Date(year, month, day);
                const lunar = LunarCalendar.solar2lunar(solarDate);
                if (lunar && lunar.month === h.month && lunar.day === h.day && !lunar.isLeap) {
                    holidays.push(h.name);
                }
            } catch (e) { /* 农历转换失败忽略 */ }
        } else if (h.nthWeekday) {
            const nthDate = getNthWeekday(year, h.month - 1, h.weekday, h.nth);
            if (nthDate && nthDate.getMonth() === month && nthDate.getDate() === day) {
                holidays.push(h.name);
            }
        } else if (!h.lunar) {
            if (h.month === month + 1 && h.day === day) holidays.push(h.name);
        }
    }
    return holidays.length > 0 ? holidays[0] : null;
}

// ===== 页面导航历史管理器 =====
const NavigationManager = {
    history: [], // 页面历史栈
    currentWechatTab: 'chats', // 记录当前微信tab
    
    // 推入新页面
    push(pageId) {
        this.history.push(pageId);
    },
    
    // 弹出当前页面，返回上一页
    pop() {
        if (this.history.length > 0) {
            this.history.pop(); // 移除当前页
            return this.history[this.history.length - 1]; // 返回上一页
        }
        return 'home';
    },
    
    // 获取当前页面
    current() {
        return this.history[this.history.length - 1] || 'home';
    },
    
    // 清空历史（返回主屏）
    clear() {
        this.history = [];
    },
    
    // 记录当前微信tab
    saveWechatTab() {
        const activeTab = document.querySelector('#wechat .wechat-tab.active');
        if (activeTab) {
            this.currentWechatTab = activeTab.dataset.tab || 'chats';
        }
    },
    
    // 恢复微信tab
    restoreWechatTab() {
        const targetTab = this.currentWechatTab || 'chats';
        
        // 更新tab激活状态
        document.querySelectorAll('#wechat .wechat-tab').forEach(t => t.classList.remove('active'));
        const activeTab = document.querySelector(`#wechat .wechat-tab[data-tab="${targetTab}"]`);
        if (activeTab) activeTab.classList.add('active');
        
        // 更新内容显示
        document.querySelectorAll('#wechat .wechat-tab-content').forEach(c => c.classList.remove('active'));
        const activeContent = document.getElementById(`wechat-${targetTab}`);
        if (activeContent) activeContent.classList.add('active');
        
        // 更新标题和按钮
        if (window.updateWechatTitle) window.updateWechatTitle(targetTab);
        if (window.updateWechatAddButton) window.updateWechatAddButton(targetTab);
        
        // 控制天气和刷新按钮显示
        const weatherBtn = document.getElementById('wechat-weather-btn');
        const refreshBtn = document.getElementById('wechat-refresh-btn');
        if (weatherBtn && refreshBtn) {
            if (targetTab === 'moments') {
                weatherBtn.style.display = 'flex';
                refreshBtn.style.display = 'flex';
                // 切换到朋友圈tab时刷新渲染，确保显示最新数据
                if (window.MomentsManager && MomentsManager._doRenderMomentsList) {
                    MomentsManager._doRenderMomentsList();
                }
            } else {
                weatherBtn.style.display = 'none';
                refreshBtn.style.display = 'none';
            }
        }
    },
    
    // 检查是否是app的首页
    isAppHomePage(pageId) {
        const appHomePages = ['wechat', 'weather', 'settings', 'meet', 'calendar', 
                             'notes', 'clock', 'theme', 'findphone', 'books', 'worldbook', 
                             'endlesssummer', 'memory', 'driftbottle', 'trace', 'monitor', 'work', 'font',
                             'drift-bottle-app', 'dreamland', 'qingshi'];
        return appHomePages.includes(pageId);
    },
    
    // 导航到指定页面
    navigate(pageId) {
        // 调试日志已移除
        const pages = document.querySelectorAll('.page');
        const targetPage = document.getElementById(pageId);
        
        if (!targetPage) {
            console.error('页面不存在:', pageId);
            return;
        }
        
        // 隐藏其他页面（同时清理残留的动画类，防止非活跃页面保持可见/可交互）
        pages.forEach(page => {
            if (page.id !== pageId) {
                page.classList.remove('active', 'slide-in', 'slide-out', 'slide-from-right');
            }
        });
        
        // 显示目标页面
        targetPage.classList.add('active');
        
        // 关键修复：当目标不是 home 时，隐藏 home 页面防止 backdrop-filter 叠加导致模糊
        const homePage = document.getElementById('home');
        const screenContent = document.querySelector('.screen-content');
        if (pageId !== 'home' && homePage) {
            homePage.style.visibility = 'hidden';
            homePage.style.opacity = '0';
            // 修复手机外框模式下的渲染模糊问题
            if (screenContent) screenContent.style.willChange = 'transform';
        } else if (pageId === 'home' && homePage) {
            homePage.style.visibility = '';
            homePage.style.opacity = '';
            // 主屏不需要 will-change，避免影响 widget 渲染
            if (screenContent) screenContent.style.willChange = '';
        }
        
        // 推入历史
        this.push(pageId);
        
        // 调试日志已移除
    }
};
window.NavigationManager = NavigationManager;

// 更新时间（支持虚拟日历）
let lastCheckDate = ''; // 记录上次检查的日期

function updateTime() {
    const _rawNow = VirtualCalendar.getCurrentDate();
    const now = (window.CalendarCountryManager && CalendarCountryManager.getTimezone())
        ? CalendarCountryManager.getCountryDate()
        : _rawNow;
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    document.getElementById('time').textContent = `${hours}:${minutes}`;
    
    // 更新小部件时间和日期
    const widgetTime = document.getElementById('widget-time');
    const widgetDate = document.getElementById('widget-date');
    if (widgetTime) {
        widgetTime.textContent = `${hours}:${minutes}`;
    }
    if (widgetDate) {
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const lunar = getLunarDate(now);
        widgetDate.textContent = `${month}/${day} ${lunar}`;
    }
    
    // 每日零点自动更新天气（跨天检测）- 已禁用，只能通过按钮手动触发
    const currentDateStr = now.toDateString();
    // if (lastCheckDate && lastCheckDate !== currentDateStr) {
    //     // 日期变更，触发天气更新
    //     if (window.WeatherSettingsManager) {
    //         console.log('[系统] 检测到日期变更，自动更新天气...');
    //         window.WeatherSettingsManager.refreshWeather();
    //     }
    // }
    lastCheckDate = currentDateStr;
}

// 初始化时间并每分钟更新（注册到 AppLifecycle，挂后台时暂停）
updateTime();
let _globalTimeUpdateTimer = setInterval(updateTime, 60000);
if (typeof AppLifecycle !== 'undefined') {
    AppLifecycle.onHidden(() => {
        if (_globalTimeUpdateTimer) {
            clearInterval(_globalTimeUpdateTimer);
            _globalTimeUpdateTimer = null;
        }
    });
    AppLifecycle.onVisible(() => {
        if (!_globalTimeUpdateTimer) {
            try { updateTime(); } catch (e) {}
            _globalTimeUpdateTimer = setInterval(updateTime, 60000);
        }
    });
}

// 全局禁用右键菜单（输入框/可编辑区例外）
document.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (t?.matches?.('input, textarea') || t?.closest?.('[contenteditable="true"]')) {
        return;
    }
    e.preventDefault();
}, { passive: false });

// 初始化所有功能（在DOM加载完成后统一执行）
document.addEventListener('DOMContentLoaded', async () => {
    // ===== 设备锁检查（APK 端优先执行）=====
    if (window.DeviceLock) {
        const unlocked = await window.DeviceLock.init();
        if (!unlocked) {
            console.log('[App] 设备未激活，等待用户输入激活码...');
            // 设备锁未通过时，不继续初始化其他功能
            // 等激活成功后会移除锁定界面并启动定期校验
            return;
        }
    }
    
    // ===== Android APK 输入框优化 =====
    // 修复 Android WebView 中输入框无法在中间插入文字的问题
    if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
        console.log('📱 APK 端：应用输入框优化');
        
        // 为所有输入框添加触摸事件优化
        const optimizeInputs = () => {
            const inputs = document.querySelectorAll('input[type="text"], input[type="number"], input[type="password"], input[type="email"], input[type="url"], input[type="tel"], input[type="search"], textarea');
            
            inputs.forEach(input => {
                // 跳过已优化的输入框
                if (input.dataset.androidOptimized) return;
                input.dataset.androidOptimized = 'true';
                
                // 点击事件 - 确保光标可以定位到点击位置
                input.addEventListener('click', (e) => {
                    // 确保输入框获得焦点
                    if (document.activeElement !== input) {
                        input.focus();
                    }
                    // 不阻止默认行为，让浏览器正常处理光标定位
                }, { passive: true });
                
                // 移除 touchend 的干扰性事件派发
                // 原来的代码会在 touchend 时派发 input 事件，这会干扰中文输入法
                // 导致光标位置跳转到末尾，现在移除这个处理
            });
        };
        
        // 初始优化
        optimizeInputs();
        
        // 监听 DOM 变化，为动态添加的输入框也应用优化
        const observer = new MutationObserver((mutations) => {
            let hasNewInputs = false;
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType === 1) {
                        if (node.matches?.('input, textarea') || node.querySelector?.('input, textarea')) {
                            hasNewInputs = true;
                        }
                    }
                });
            });
            if (hasNewInputs) {
                optimizeInputs();
            }
        });
        
        observer.observe(document.body, { childList: true, subtree: true });
        
        // ===== APK 滚动卡顿检测与恢复 =====
        console.log('📱 APK 端：启用滚动卡顿检测');
        
        // 监测滚动是否卡住
        let lastTouchTime = 0;
        let touchStartY = 0;
        let isScrolling = false;
        let scrollCheckTimer = null;
        
        // 监听聊天容器的触摸事件
        document.addEventListener('touchstart', (e) => {
            const chatMessages = document.getElementById('chat-messages');
            if (!chatMessages || !chatMessages.contains(e.target)) return;
            
            lastTouchTime = Date.now();
            touchStartY = e.touches[0].clientY;
            isScrolling = true;
            
            // 清除之前的检测定时器
            if (scrollCheckTimer) clearTimeout(scrollCheckTimer);
        }, { passive: true });
        
        document.addEventListener('touchmove', (e) => {
            if (!isScrolling) return;
            lastTouchTime = Date.now();
        }, { passive: true });
        
        document.addEventListener('touchend', (e) => {
            if (!isScrolling) return;
            isScrolling = false;
            
            // 延迟检查滚动是否正常结束
            scrollCheckTimer = setTimeout(() => {
                const chatMessages = document.getElementById('chat-messages');
                if (!chatMessages) return;
                
                // 强制重新计算布局，防止卡顿
                chatMessages.style.willChange = 'auto';
                void chatMessages.offsetHeight; // 触发重排
                chatMessages.style.willChange = 'scroll-position';
            }, 100);
        }, { passive: true });
        
        // 定期检测并修复可能的渲染卡顿
        setInterval(() => {
            const chatMessages = document.getElementById('chat-messages');
            const chatPage = document.getElementById('chat');
            
            // 只在聊天页面激活时检测
            if (!chatMessages || !chatPage?.classList.contains('active')) return;
            
            // 检查是否有未处理的触摸事件导致的卡顿
            if (isScrolling && Date.now() - lastTouchTime > 2000) {
                console.log('⚠️ 检测到可能的滚动卡顿，尝试恢复...');
                isScrolling = false;
                
                // 强制重新布局
                chatMessages.style.display = 'none';
                void chatMessages.offsetHeight;
                chatMessages.style.display = '';
            }
        }, 3000);
    }
    
    // 白屏自动修复机制 - 每秒检查页面状态，防止极端情况下卡白屏
    setInterval(() => {
        const homePage = document.getElementById('home');
        const activePages = Array.from(document.querySelectorAll('.page.active'));
        const homeIsHidden = homePage?.style.visibility === 'hidden' || homePage?.style.opacity === '0';
        const noActiveVisible = activePages.length === 0 || 
            (activePages.length === 1 && activePages[0].id === 'home' && homeIsHidden);
        
        // 自动修复：如果检测到白屏状态，恢复home页面
        if ((noActiveVisible || (homeIsHidden && activePages.every(p => p.id === 'home'))) && homePage && homeIsHidden) {
            homePage.style.visibility = '';
            homePage.style.opacity = '';
            if (!homePage.classList.contains('active')) {
                homePage.classList.add('active');
            }
        }
    }, 1000);
    
    try {
        // 加载自定义App图标
        try {
            // 旧数据迁移：custom_app_icons → custom_app_config
            const oldRecord = await AppDB.appSettings.get('custom_app_icons');
            if (oldRecord?.value && typeof oldRecord.value === 'object') {
                const migrated = {};
                for (const [app, iconData] of Object.entries(oldRecord.value)) {
                    migrated[app] = { icon: iconData };
                }
                const existingNew = await AppDB.appSettings.get('custom_app_config');
                const existingConfig = existingNew?.value || {};
                const merged = { ...migrated, ...existingConfig };
                await AppDB.appSettings.put({ key: 'custom_app_config', value: merged });
                await AppDB.appSettings.delete('custom_app_icons');
                console.log(`✅ 已迁移 ${Object.keys(oldRecord.value).length} 个旧图标配置`);
            }
            
            // 加载并应用所有App图标
            const configRecord = await AppDB.appSettings.get('custom_app_config');
            const allConfig = configRecord?.value || {};
            for (const [appName, config] of Object.entries(allConfig)) {
                applyAppIcon(appName, config.icon);
                updateResetBtnVisibility(appName, true);
            }
            if (Object.keys(allConfig).length > 0) {
                console.log(`✅ 已加载 ${Object.keys(allConfig).length} 个App自定义图标`);
            }
        } catch (error) {
            console.error('❌ 加载App自定义图标失败:', error);
        }
        
        // 先初始化遇见管理器（MeetManager 和 WorldbookManager）
        // 【重要】每个 await 必须独立 try-catch，防止单个模块失败导致后续 LockScreenManager.init() 被跳过
        if (window.MeetManager) {
            try {
                await MeetManager.init();
            } catch(e) {
                console.error('[Init] MeetManager.init 异常:', e);
            }
        }
        if (window.WorldbookManager) {
            try {
                await WorldbookManager.init();
            } catch(e) {
                console.error('[Init] WorldbookManager.init 异常:', e);
            }
        }
        
        // 初始化记忆管理器（先执行 v19 旧数据迁移，再初始化 MemoryManager）
        if (window.MemoryMigration) {
            try {
                await MemoryMigration.run();
            } catch(e) {
            }
        }
        if (window.MemoryManager) {
            try {
                MemoryManager.init();
            } catch(e) {
            }
        }

        // 初始化情事了了 —— 先执行回溯处理，再初始化 QingShiManager
        if (window.BookRetrospect) {
            try {
                await BookRetrospect.run();
            } catch(e) {
                console.error('[Init] BookRetrospect.run 异常:', e);
            }
        }
        if (window.QingShiManager) {
            try {
                QingShiManager.init();
            } catch(e) {
                console.error('[Init] QingShiManager.init 异常:', e);
            }
        }

        // 初始化桌宠管理器
        if (window.DesktopPetManager) {
            try {
                DesktopPetManager.init();
            } catch(e) {
                console.error('[Init] DesktopPetManager.init 异常:', e);
            }
        }
        
        // 初始化CSS美化管理器
        if (typeof CSSManager !== 'undefined') {
            try {
                await CSSManager.init();
            } catch(e) {
                console.error('[Init] CSSManager.init 异常:', e);
            }
        }
        
        // 再初始化聊天管理器（依赖 MeetManager）
        if (window.ChatManager) {
            try {
                ChatManager.init();
            } catch(e) {
                console.error('[Init] ChatManager.init 异常:', e);
            }
        }
        
        // 初始化格式修正管理器
        if (window.FormatFixerManager) {
            FormatFixerManager.init();
        }
        
        // 初始化语音管理器
        if (window.VoiceManager) {
            VoiceManager.init();
        }
        
        // 初始化地址地图管理器
        if (window.AddressMapManager) {
            AddressMapManager.init();
        }
        
        // 确保微信初始状态正确（显示第一个tab）
        if (typeof resetWechatToHome === 'function') {
            setTimeout(() => {
                resetWechatToHome();
            }, 100);
        }
        
        // 主屏底栏导航切换
        const homeNavItems = document.querySelectorAll('.home-nav-item');
        const pages = document.querySelectorAll('.page');

        homeNavItems.forEach(navItem => {
            navItem.addEventListener('click', function() {
                const targetPage = this.getAttribute('data-page');
                vibrate();
                
                setTimeout(() => {
                    pages.forEach(page => page.classList.remove('active'));
                    
                    // 延迟清除样式，让closing动画完成
                    setTimeout(() => {
                        pages.forEach(page => {
                            if (page.id !== 'home' && !page.classList.contains('active')) {
                                page.style.opacity = '';
                                page.style.visibility = '';
                                page.style.transform = '';
                                page.style.pointerEvents = '';
                                page.style.zIndex = '';
                            }
                        });
                    }, 350);
                    
                    const target = document.getElementById(targetPage);
                    if (target) {
                        // 清空导航历史，添加app首页
                        NavigationManager.clear();
                        NavigationManager.push(targetPage);
                        
                        target.classList.add('active');
                        
                        // 处理 will-change 修复手机外框模式的渲染问题
                        const screenContent = document.querySelector('.screen-content');
                        if (targetPage !== 'home') {
                            target.style.opacity = '1';
                            target.style.visibility = 'visible';
                            target.style.transform = 'scale(1)';
                            target.style.pointerEvents = 'auto';
                            target.style.zIndex = '10';
                            // 非主屏需要 will-change
                            if (screenContent) screenContent.style.willChange = 'transform';
                        } else {
                            // 主屏不需要 will-change
                            if (screenContent) screenContent.style.willChange = '';
                        }
                        
                        // 如果是天气页面，确保主视图处于激活状态
                        if (targetPage === 'weather') {
                            const weatherMainView = target.querySelector('.weather-main-view');
                            const weatherSettingsView = target.querySelector('.weather-settings-view');
                            if (weatherMainView) weatherMainView.classList.add('active');
                            if (weatherSettingsView) {
                                weatherSettingsView.classList.remove('active');
                                weatherSettingsView.classList.remove('slide-left');
                            }
                            if (weatherMainView) weatherMainView.classList.remove('slide-left');
                        }
                    }
                }, 100);
            });
        });

        // 返回按钮功能
        const backButtons = document.querySelectorAll('.back-btn');
        
        backButtons.forEach(btn => {
            // 跳过有特殊ID的返回按钮（它们有专门的处理器）
            if (btn.id === 'back-from-create' || 
                btn.id === 'close-weather-settings' || 
                btn.id === 'chat-back-btn' || 
                btn.id === 'chat-settings-back' ||
                btn.id === 'group-chat-settings-back' ||
                btn.id === 'group-memory-sea-back' ||
                btn.id === 'group-memory-day-back' ||
                btn.id === 'back-from-ai-persona' ||
                btn.id === 'contact-detail-back' ||
                btn.id === 'contact-moments-back' ||
                btn.id === 'my-moments-back' ||
                btn.id === 'memory-detail-back' ||
                btn.id === 'memory-sea-back' ||
                btn.id === 'memory-day-back' ||
                btn.id === 'es-account-back-btn' ||
                btn.id === 'es-my-back-btn' ||
                btn.id === 'es-notifications-back-btn' ||
                btn.id === 'fp-wechat-back' ||
                btn.id === 'fp-me-profile-back' ||
                btn.id === 'fp-contact-detail-back' ||
                btn.id === 'fp-wallet-back' ||
                btn.id === 'fp-wallet-trans-back' ||
                btn.id === 'fp-desktop-back' ||
                btn.id === 'qingshi-reality-trace-back' ||
                btn.id === 'qingshi-reality-trace-settings-back' ||
                btn.id === 'qingshi-reality-trace-write-back' ||
                btn.id === 'chat-search-back') {
                return;
            }
            
            btn.addEventListener('click', function() {
                const currentPage = document.querySelector('.page.active');
                const currentPageId = currentPage ? currentPage.id : null;
                const homePage = document.getElementById('home');
                
                vibrate();
                
                // 判断是否是app首页
                const isAppHome = NavigationManager.isAppHomePage(currentPageId);
                let targetPage;
                
                if (isAppHome) {
                    // app首页返回主屏 - 使用缩放动效
                    targetPage = 'home';
                    NavigationManager.clear();
                    
                    if (currentPage && currentPage.id !== targetPage) {
                        const homeEl = document.getElementById('home');
                        
                        // 关键修复：在动画开始前就恢复home可见性，避免白屏
                        if (homeEl) {
                            homeEl.style.visibility = '';
                            homeEl.style.opacity = '';
                        }
                        
                        // 清除行内样式和动画类
                        currentPage.style.opacity = '';
                        currentPage.style.transform = '';
                        currentPage.style.zIndex = '';
                        currentPage.classList.remove('slide-out', 'slide-in', 'slide-from-right');
                        
                        // 使用缩放动效退出
                        currentPage.classList.add('closing');
                        
                        setTimeout(() => {
                            currentPage.classList.remove('active', 'closing');
                            currentPage.style.visibility = '';
                            currentPage.style.pointerEvents = '';
                            
                            if (homeEl) {
                                homeEl.classList.add('active');
                                // 清除 will-change
                                const screenContent = document.querySelector('.screen-content');
                                if (screenContent) screenContent.style.willChange = '';
                            }
                        }, 300);
                    }
                } else {
                    // app内功能页面返回上一页 - 使用滑动动效
                    targetPage = NavigationManager.pop();
                    if (!targetPage) {
                        targetPage = this.getAttribute('data-back') || 'home';
                    }
                    
                    if (currentPage && currentPage.id !== targetPage) {
                        const targetEl = document.getElementById(targetPage);
                        
                        if (targetEl) {
                            // 当前页面滑动到右边
                            currentPage.classList.remove('active', 'slide-in');
                            currentPage.classList.add('slide-from-right');
                            
                            // 上一页从左边滑回
                            targetEl.classList.remove('slide-out');
                            targetEl.classList.add('slide-in', 'active');
                            
                            // 如果返回的是微信页面，恢复之前的tab状态
                            if (targetPage === 'wechat') {
                                setTimeout(() => {
                                    NavigationManager.restoreWechatTab();
                                }, 50);
                            }
                            
                            // 如果返回的是home，恢复其可见性
                            if (targetPage === 'home') {
                                targetEl.style.visibility = '';
                                targetEl.style.opacity = '';
                                const screenContent = document.querySelector('.screen-content');
                                if (screenContent) screenContent.style.willChange = '';
                            }
                            
                            // 清理样式
                            setTimeout(() => {
                                currentPage.classList.remove('slide-from-right');
                                currentPage.style.opacity = '';
                                currentPage.style.transform = '';
                                currentPage.style.visibility = '';
                                currentPage.style.pointerEvents = '';
                            }, 300);
                        } else {
                            // 目标页面不存在时，回退到主屏
                            currentPage.classList.remove('active');
                            currentPage.style.opacity = '';
                            currentPage.style.transform = '';
                            currentPage.style.visibility = '';
                            currentPage.style.pointerEvents = '';
                            
                            const homePage = document.getElementById('home');
                            if (homePage) {
                                homePage.classList.add('active');
                                homePage.style.visibility = '';
                                homePage.style.opacity = '';
                            }
                            NavigationManager.clear();
                        }
                    }
                }
            });
        });

        // 设置项点击效果
        const settingsItems = document.querySelectorAll('.settings-item');
        settingsItems.forEach(item => {
            item.addEventListener('click', function() {
                this.style.background = '#f0f0f0';
                setTimeout(() => {
                    this.style.background = 'white';
                }, 100);
                vibrate();
            });
        });
        
        // 主屏App图标点击事件
        const appIcons = document.querySelectorAll('.app-icon, .drift-bottle-widget, .trace-content-widget');
        
        appIcons.forEach(icon => {
            icon.addEventListener('click', function() {
                const appPage = this.getAttribute('data-app');
                
                if (appPage) {
                    this.classList.add('launching');
                    vibrate();
                    
                    // 图标launching动画时长约250ms，在60ms时开始页面切换
                    setTimeout(() => {
                        // 移除所有页面的active类
                        pages.forEach(page => page.classList.remove('active'));
                        
                        // 延迟清除样式，让closing动画完成
                        setTimeout(() => {
                            pages.forEach(page => {
                                if (page.id !== 'home' && !page.classList.contains('active')) {
                                    page.style.opacity = '';
                                    page.style.visibility = '';
                                    page.style.transform = '';
                                    page.style.pointerEvents = '';
                                    page.style.zIndex = '';
                                }
                            });
                        }, 350);
                        
                        const targetPage = document.getElementById(appPage);
                        if (targetPage) {
                            // 清空导航历史，添加app首页
                            NavigationManager.clear();
                            NavigationManager.push(appPage);
                            
                            // 清除滑动类
                            targetPage.classList.remove('slide-out', 'slide-in', 'slide-from-right');
                            targetPage.classList.add('active');
                            
                            // 强制设置样式，确保使用缩放动效
                            targetPage.style.opacity = '1';
                            targetPage.style.visibility = 'visible';
                            targetPage.style.transform = 'scale(1)';
                            targetPage.style.pointerEvents = 'auto';
                            targetPage.style.zIndex = '10';
                            
                            // 关键修复：隐藏 home 页面防止 backdrop-filter 叠加导致模糊
                            const homePage = document.getElementById('home');
                            if (homePage && appPage !== 'home') {
                                homePage.style.visibility = 'hidden';
                                homePage.style.opacity = '0';
                                // 修复手机外框模式下的渲染模糊问题
                                const screenContent = document.querySelector('.screen-content');
                                if (screenContent) screenContent.style.willChange = 'transform';
                            }
                            
                            // 如果是天气页面，确保主视图处于激活状态
                            if (appPage === 'weather') {
                                const weatherMainView = targetPage.querySelector('.weather-main-view');
                                const weatherSettingsView = targetPage.querySelector('.weather-settings-view');
                                if (weatherMainView) weatherMainView.classList.add('active');
                                if (weatherSettingsView) {
                                    weatherSettingsView.classList.remove('active');
                                    weatherSettingsView.classList.remove('slide-left');
                                }
                                if (weatherMainView) weatherMainView.classList.remove('slide-left');
                            }
                            
                            // 如果是微信页面，重置到聊天列表
                            if (appPage === 'wechat') {
                                resetWechatToHome();
                            }
                            
                            // 如果是踪迹页面，调用show方法
                            if (appPage === 'trace' && window.TraceManager) {
                                TraceManager.show();
                            }
                            
                            // 如果是记忆页面，渲染联系人
                            if (appPage === 'memory' && window.MemoryManager) {
                                MemoryManager.show();
                            }

                            // 如果是情事了了页面，调用 show
                            if (appPage === 'qingshi' && window.QingShiManager) {
                                QingShiManager.show();
                            }
                        } else {
                            console.error('找不到页面:', appPage);
                        }
                        
                        setTimeout(() => {
                            this.classList.remove('launching');
                        }, 150);
                    }, 60);
                } else {
                    vibrate();
                }
            });
        });
        
        // 初始化UI管理器
        FontManager.init();
        WallpaperManager.init();
        LockScreenManager.init();
        
        // 加载主题模式
        loadThemeMode();
        
        // 初始化钱包管理器
        if (window.WalletManager) {
            WalletManager.init();
        }
        
        // 初始化朋友圈管理器
        if (window.MomentsManager) {
            await MomentsManager.init();
        }
        if (window.PostMomentManager) {
            PostMomentManager.init();
        }
        if (window.MyMomentsManager) {
            await MyMomentsManager.init();
        }
        
        // 初始化天气功能
        WeatherForecastGenerator.init();
        if (window.DynamicWeatherManager) {
            DynamicWeatherManager.init();
        }
        
        // 恢复天气页面的城市显示（显示真实城市名）
        const savedCityRecord = await AppDB.appSettings.get('weather-city-name');
        const savedCity = savedCityRecord?.value;
        if (savedCity && savedCity !== '---' && savedCity.trim() !== '') {
            const weatherLocation = document.querySelector('.weather-location');
            if (weatherLocation) {
                const locationIcon = weatherLocation.querySelector('.location-icon');
                weatherLocation.innerHTML = '';
                if (locationIcon) {
                    weatherLocation.appendChild(locationIcon.cloneNode(true));
                }
                weatherLocation.appendChild(document.createTextNode(' ' + savedCity));
            }
        }
        // 恢复虚拟城市标签
        const savedVirtualCityRecord = await AppDB.appSettings.get('weather-virtual-city');
        const savedVirtualCity = savedVirtualCityRecord?.value;
        const virtualCityLabel = document.getElementById('weather-virtual-city-label');
        if (virtualCityLabel) {
            if (savedVirtualCity) {
                virtualCityLabel.textContent = '虚拟城市名：' + savedVirtualCity;
                virtualCityLabel.style.display = '';
            } else {
                virtualCityLabel.style.display = 'none';
            }
        }
        
        // 恢复小部件数据
        const homeWidget = document.getElementById('home-widget');
        const widgetAvatar = document.getElementById('widget-avatar');
        const noteAvatar = document.getElementById('note-avatar');
        
        console.log('[调试-恢复] 开始恢复小部件数据...');
        
        // 恢复可编辑文本
        for (const id of Object.keys(editableTexts)) {
            const record = await AppDB.appSettings.get(id);
            console.log(`[调试-恢复] ${id}:`, record ? '有数据' : '无数据', record?.value || '');
            if (record?.value) {
                const element = document.getElementById(id);
                if (element) {
                    if (id === 'widget-location') {
                        const locationText = element.querySelector('.location-text');
                        if (locationText) locationText.textContent = record.value;
                    } else if (id === 'post-bubble') {
                        const inner = element.querySelector('.post-bubble-inner');
                        if (inner) inner.textContent = record.value;
                    } else {
                        element.textContent = record.value;
                    }
                }
            }
            // 加载独立颜色（不受全局字体颜色影响）
            try {
                const colorRecord = await AppDB.appSettings.get(id + '-color');
                if (colorRecord?.value) {
                    const element = document.getElementById(id);
                    if (element) {
                        const targetEl = (id === 'widget-location') ? element.querySelector('.location-text') :
                                         (id === 'post-bubble') ? element.querySelector('.post-bubble-inner') :
                                         element;
                        if (targetEl) {
                            targetEl.style.setProperty('color', colorRecord.value, 'important');
                            targetEl.dataset.colorHex = colorRecord.value;
                        }
                    }
                }
            } catch (e) { /* 静默 */ }
        }
        
        // 恢复便签内容（三行）
    for (let i = 1; i <= 3; i++) {
        const noteRecord = await AppDB.appSettings.get(`note-line-${i}`);
        console.log(`[调试-恢复] note-line-${i}:`, noteRecord ? '有数据' : '无数据', noteRecord?.value || '');
        if (noteRecord?.value) {
            const noteLine = document.getElementById(`note-line-${i}`);
            if (noteLine) {
                noteLine.textContent = noteRecord.value;
            }
        }
    }
    
    // 恢复小部件背景媒体（图片或视频，兼容旧 string 格式）
    const widgetBgRecord = await AppDB.appSettings.get('widget-bg-url');
    const widgetBgMedia = readMediaValue(widgetBgRecord?.value);
    console.log('[调试-恢复] widget-bg-url:', widgetBgRecord ? '有数据' : '无数据', widgetBgMedia ? '(kind:' + widgetBgMedia.kind + ')' : '');
    if (widgetBgMedia && homeWidget) {
        applyMediaToContainer(homeWidget, widgetBgMedia.kind, widgetBgMedia.url);
        homeWidget.classList.add('has-image');
    }

    // 恢复小部件头像
    const widgetAvatarRecord = await AppDB.appSettings.get('widget-avatar-url');
    const widgetAvatarMedia = readMediaValue(widgetAvatarRecord?.value);
    console.log('[调试-恢复] widget-avatar-url:', widgetAvatarRecord ? '有数据' : '无数据', widgetAvatarMedia ? '(kind:' + widgetAvatarMedia.kind + ')' : '');
    if (widgetAvatarMedia && widgetAvatar) {
        applyMediaToContainer(widgetAvatar, widgetAvatarMedia.kind, widgetAvatarMedia.url);
        widgetAvatar.classList.add('has-image');
    }

    // 恢复便签头像
    const noteAvatarRecord = await AppDB.appSettings.get('note-avatar-url');
    const noteAvatarMedia = readMediaValue(noteAvatarRecord?.value);
    console.log('[调试-恢复] note-avatar-url:', noteAvatarRecord ? '有数据' : '无数据', noteAvatarMedia ? '(kind:' + noteAvatarMedia.kind + ')' : '');
    if (noteAvatarMedia && noteAvatar) {
        applyMediaToContainer(noteAvatar, noteAvatarMedia.kind, noteAvatarMedia.url);
        noteAvatar.classList.add('has-image');
    }

    // 恢复帖子头像
    const postAvatarRecord = await AppDB.appSettings.get('post-avatar-url');
    const postAvatarMedia = readMediaValue(postAvatarRecord?.value);
    console.log('[调试-恢复] post-avatar-url:', postAvatarRecord ? '有数据' : '无数据', postAvatarMedia ? '(kind:' + postAvatarMedia.kind + ')' : '');
    if (postAvatarMedia && postAvatar) {
        applyMediaToContainer(postAvatar, postAvatarMedia.kind, postAvatarMedia.url);
        postAvatar.classList.add('has-image');
    }
    
    // 恢复便签标题
    const noteTitleRecord = await AppDB.appSettings.get('note-title');
    const noteTitle = document.getElementById('note-title');
    console.log('[调试-恢复] note-title:', noteTitleRecord ? '有数据' : '无数据', noteTitleRecord?.value || '');
    if (noteTitleRecord?.value && noteTitle) {
        noteTitle.textContent = noteTitleRecord.value;
    }
    
    console.log('[调试-恢复] 小部件数据恢复完成');

    // 帖子气泡：加载完文字后检测是否超出，超出则启用 marquee 滚动
    setTimeout(() => {
        if (typeof refreshBubbleScroll === 'function') refreshBubbleScroll();
    }, 50);
    
    } catch (error) {
        console.error('初始化过程中出错:', error);
    }
});

// 全局辅助函数：获取包含城市信息的完整用户人设
async function getUserPersonaWithCity(myPersona = null) {
    // 如果没有传入人设对象，从 IndexedDB 读取
    if (!myPersona) {
        const savedPersonaRecord = await AppDB.appSettings.get('my_persona');
        myPersona = savedPersonaRecord?.value || {};
    }
    
    // 读取城市信息
    const cityRecord = await AppDB.appSettings.get('my_city');
    const climateRecord = await AppDB.appSettings.get('my_climate_desc');
    const city = cityRecord?.value;
    const climate = climateRecord?.value;
    
    // 如果有城市信息，追加到人设中
    let cityInfo = '';
    if (city && city !== '---') {
        cityInfo = `\n当前所在城市：${city}`;
        if (climate && climate.trim()) {
            cityInfo += `，当地气候：${climate}`;
        }
    }
    
    return {
        persona: myPersona,
        cityInfo: cityInfo,
        // 返回格式化后的完整信息（用于构建 AI prompt）
        fullInfo: cityInfo ? cityInfo : ''
    };
}

// 字体管理系统
const FontManager = {
    customFonts: [],
    currentFont: null,
    maxSlots: 6,
    selectedFile: null,  // 保存用户选择的字体文件
    _lastFontLoadError: null,  // 【字体诊断】loadFontFace 失败时的具体原因，供 confirmAddFont 弹窗显示

    async init() {
        await this.loadCustomFonts();
        this.initPreview();
        this.initBuiltInFonts();
        this.initCustomSlots();
        this.initModal();
        this.initResetButton();
        this.initAddSlotButton();
        await this.loadAllFontFaces();
        await this.loadCurrentFont();
        await this.initGlobalFontControls();
    },

    async loadCustomFonts() {
        const record = await AppDB.appSettings.get('custom-fonts');
        if (record) {
            this.customFonts = record.value;
        } else {
            this.customFonts = new Array(this.maxSlots).fill(null);
        }
    },

    async loadAllFontFaces() {
        const fonts = this.customFonts.filter(f => f !== null);
        if (fonts.length === 0) return;
        const results = await Promise.allSettled(fonts.map(f => this.loadFontFace(f)));
        // 如果有字体首次下载并缓存了buffer，统一保存到IndexedDB
        if (results.some(r => r.status === 'fulfilled' && r.value === 'cached')) {
            await this.saveCustomFonts();
        }
    },

    async saveCustomFonts() {
        await AppDB.appSettings.put({ key: 'custom-fonts', value: this.customFonts });
    },

    async loadCurrentFont() {
        const record = await AppDB.appSettings.get('current-font');
        if (record) {
            const fontData = record.value;
            this.applyFont(fontData.family, fontData.name);
        }
    },

    async saveCurrentFont(family, name) {
        await AppDB.appSettings.put({ key: 'current-font', value: { family, name } });
    },

    initPreview() {
        const previewText = document.getElementById('preview-text');
        if (previewText) {
            this.previewText = previewText;
        }
    },

    initBuiltInFonts() {
        const fontItems = document.querySelectorAll('.font-item[data-font-id]');
        fontItems.forEach(item => {
            item.addEventListener('click', () => {
                const fontId = item.getAttribute('data-font-id');
                const fontFamily = fontId === 'system' ? '' : item.getAttribute('data-font-family');
                const fontName = item.querySelector('.font-name').textContent;
                
                // 更新选中状态
                document.querySelectorAll('.font-item').forEach(i => i.classList.remove('active'));
                document.querySelectorAll('.custom-font-slot').forEach(s => s.classList.remove('active'));
                item.classList.add('active');
                
                this.applyFont(fontFamily, fontName);
                vibrate();
            });
        });
    },

    initCustomSlots() {
        const container = document.getElementById('custom-font-list');
        container.innerHTML = '';
        
        for (let i = 0; i < this.customFonts.length; i++) {
            const font = this.customFonts[i];
            const slot = this.createSlot(i, font);
            container.appendChild(slot);
        }
        
        // 更新卡槽计数
        const countEl = document.getElementById('custom-font-count');
        if (countEl) {
            const used = this.customFonts.filter(f => f !== null).length;
            countEl.textContent = `（${used}/${this.customFonts.length}个卡槽）`;
        }
    },

    createSlot(index, font) {
        const slot = document.createElement('div');
        slot.className = 'custom-font-slot';
        slot.dataset.index = index;
        
        if (font) {
            slot.classList.add('has-font');
            slot.innerHTML = `
                <div class="slot-icon">Aa</div>
                <div class="slot-info">
                    <div class="slot-name">${font.name}</div>
                    <div class="slot-source">${font.type === 'url' ? font.source : '本地文件'}</div>
                </div>
                <div class="slot-actions">
                    <button class="slot-btn delete-btn" data-action="delete">删除</button>
                </div>
                <span class="slot-check">✓</span>
            `;
            
            // 点击应用字体（若字体未加载则重新尝试）
            slot.addEventListener('click', async (e) => {
                if (!e.target.classList.contains('delete-btn')) {
                    const loadResult = await this.loadFontFace(font);
                    if (loadResult === 'cached') await this.saveCustomFonts();
                    document.querySelectorAll('.font-item').forEach(i => i.classList.remove('active'));
                    document.querySelectorAll('.custom-font-slot').forEach(s => s.classList.remove('active'));
                    slot.classList.add('active');
                    this.applyFont(font.family, font.name);
                    vibrate();
                }
            });
            
            // 删除按钮
            const deleteBtn = slot.querySelector('.delete-btn');
            deleteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteFont(index);
            });
        } else {
            slot.classList.add('empty');
            slot.innerHTML = `
                <div class="slot-icon">+</div>
                <div class="slot-info">
                    <div class="slot-name">空卡槽 ${index + 1}</div>
                    <div class="slot-source">点击添加自定义字体</div>
                </div>
            `;
            
            slot.addEventListener('click', () => {
                this.openAddFontModal(index);
                vibrate();
            });
        }
        
        return slot;
    },

    openAddFontModal(slotIndex) {
        this.currentEditingSlot = slotIndex;
        const modal = document.getElementById('add-font-modal');
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 清空表单
        document.getElementById('custom-font-name').value = '';
        document.getElementById('font-url').value = '';
        document.getElementById('font-file').value = '';
        this.selectedFile = null;  // 清除保存的文件对象
        document.getElementById('selected-file-info').style.display = 'none';
        
        // 重置导入模式为URL（防止其他模态框操作污染状态）
        modal.querySelectorAll('.source-option').forEach(o => o.classList.remove('active'));
        const urlOption = modal.querySelector('.source-option[data-type="url"]');
        if (urlOption) urlOption.classList.add('active');
        const urlGroup = modal.querySelector('.import-url-group');
        const fileGroup = modal.querySelector('.import-file-group');
        if (urlGroup) urlGroup.style.display = 'block';
        if (fileGroup) fileGroup.style.display = 'none';
    },

    closeAddFontModal() {
        const modal = document.getElementById('add-font-modal');
        modal.style.display = 'none';
        this.currentEditingSlot = null;
        this.selectedFile = null;  // 清除保存的文件对象
    },

    initModal() {
        const modal = document.getElementById('add-font-modal');
        const overlay = modal.querySelector('.modal-overlay');
        const closeBtn = document.getElementById('close-add-font-modal');
        const cancelBtn = document.getElementById('cancel-add-font');
        const confirmBtn = document.getElementById('confirm-add-font');
        const modalContent = modal.querySelector('.modal-content');
        
        // 关闭按钮
        closeBtn.addEventListener('click', () => this.closeAddFontModal());
        cancelBtn.addEventListener('click', () => this.closeAddFontModal());
        
        // 点击modal容器关闭（但不包括modal-content）
        modal.addEventListener('click', (e) => {
            if (e.target === modal || e.target === overlay) {
                this.closeAddFontModal();
            }
        });
        
        // 防止modal-content的点击事件冒泡
        modalContent.addEventListener('click', (e) => {
            e.stopPropagation();
        });
        
        // 导入方式切换（限定在字体模态框内部）
        const sourceOptions = modal.querySelectorAll('.source-option');
        sourceOptions.forEach(option => {
            option.addEventListener('click', () => {
                sourceOptions.forEach(o => o.classList.remove('active'));
                option.classList.add('active');
                
                const type = option.dataset.type;
                if (type === 'url') {
                    modal.querySelector('.import-url-group').style.display = 'block';
                    modal.querySelector('.import-file-group').style.display = 'none';
                } else {
                    modal.querySelector('.import-url-group').style.display = 'none';
                    modal.querySelector('.import-file-group').style.display = 'block';
                }
                vibrate();
            });
        });
        
        // 文件上传
        const fileInput = document.getElementById('font-file');
        const uploadArea = document.getElementById('file-upload-area');
        const fileInfo = document.getElementById('selected-file-info');
        
        uploadArea.addEventListener('click', () => {
            fileInput.click();
            vibrate();
        });
        
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                this.selectedFile = file;  // 保存文件对象
                fileInfo.style.display = 'flex';
                fileInfo.querySelector('.file-name-display').textContent = file.name;
                
                // 自动从文件名提取字体名称（去掉扩展名）
                const fontName = file.name.replace(/\.(woff|woff2|ttf|otf)$/i, '');
                const nameInput = document.getElementById('custom-font-name');
                if (nameInput) {
                    nameInput.value = fontName;
                }
            }
        });
        
        fileInfo.querySelector('.file-remove-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            fileInput.value = '';
            this.selectedFile = null;  // 清除保存的文件对象
            fileInfo.style.display = 'none';
            vibrate();
        });
        
        // 确认添加
        confirmBtn.addEventListener('click', () => this.confirmAddFont());
    },

    async confirmAddFont() {
        const name = document.getElementById('custom-font-name').value.trim();
        const modal = document.getElementById('add-font-modal');
        const activeOption = modal.querySelector('.source-option.active');
        const activeTab = activeOption ? activeOption.dataset.type : 'url';
        
        if (!name) {
            alert('请输入字体名称');
            return;
        }
        
        // 先验证输入
        let url = '';
        if (activeTab === 'url') {
            url = document.getElementById('font-url').value.trim();
            if (!url) {
                alert('请输入字体URL');
                return;
            }
        } else if (!this.selectedFile) {
            alert('请选择字体文件');
            return;
        }
        
        // 验证通过，立即禁用按钮防止重复点击（在任何 await 之前）
        const confirmBtn = document.getElementById('confirm-add-font');
        const originalText = confirmBtn.textContent;
        confirmBtn.disabled = true;
        confirmBtn.textContent = '加载中...';
        
        try {
            let fontData = null;
            
            if (activeTab === 'url') {
                fontData = {
                    name: name,
                    type: 'url',
                    source: url,
                    family: `CustomFont_${this.currentEditingSlot}_${Date.now()}`
                };
            } else {
                const file = this.selectedFile;
                
                // 读取文件为Base64
                const reader = new FileReader();
                const base64 = await new Promise((resolve) => {
                    reader.onload = (e) => resolve(e.target.result);
                    reader.readAsDataURL(file);
                });
                
                fontData = {
                    name: name,
                    type: 'file',
                    source: base64,
                    family: `CustomFont_${this.currentEditingSlot}_${Date.now()}`
                };
            }
            
            // 加载字体
            const success = await this.loadFontFace(fontData);
            if (success) {
                this.customFonts[this.currentEditingSlot] = fontData;
                await this.saveCustomFonts();
                this.initCustomSlots();
                this.closeAddFontModal();
            } else {
                alert('字体加载失败：' + (this._lastFontLoadError || '请检查文件格式或URL'));
            }
        } finally {
            confirmBtn.disabled = false;
            confirmBtn.textContent = originalText;
        }
    },

    async loadFontFace(fontData) {
        this._lastFontLoadError = null;
        try {
            // 检查是否已加载过该字体（避免重复注册）
            for (const face of document.fonts) {
                if (face.family === fontData.family) return true;
            }

            // URL类型：优先使用缓存的ArrayBuffer
            if (fontData.type === 'url' && fontData.cachedBuffer) {
                const fontFace = new FontFace(fontData.family, fontData.cachedBuffer);
                await fontFace.load();
                document.fonts.add(fontFace);
                return true;
            }

            // URL类型无缓存：① 先尝试直连 fetch（CORS 友好的 URL 走快路径，不耗后端流量）
            //                ② 直连失败/被 CORS 拦截/混合内容拦截 → 走 Netlify 代理（绕过 CORS）
            //                ③ 直连返回非字体内容（HTML/CSS）→ 直接报错，不走代理（避免徒劳）
            if (fontData.type === 'url') {
                let buffer = null;
                let directErrMsg = null;

                // Phase A: 直连 fetch
                const directController = new AbortController();
                const directTimeout = setTimeout(() => directController.abort(), 15000);
                try {
                    const response = await fetch(fontData.source, { signal: directController.signal });
                    clearTimeout(directTimeout);
                    if (!response.ok) {
                        directErrMsg = `HTTP ${response.status}`;
                    } else {
                        const ab = await response.arrayBuffer();
                        if (this._looksLikeFont(ab)) {
                            buffer = ab;
                        } else {
                            // 直连 200 但内容不是字体——多见于分享页/CSS 链接，再走代理也是同样内容，直接报错
                            this._lastFontLoadError = 'URL 返回的内容不是有效字体文件（可能是网页或 CSS 链接）。请确认链接直接指向 .ttf/.otf/.woff/.woff2 文件本身。';
                            return false;
                        }
                    }
                } catch (e) {
                    clearTimeout(directTimeout);
                    directErrMsg = e.name === 'AbortError' ? '请求超时(15s)' : (e.message || '网络错误');
                }

                // Phase B: 直连失败 → 走 Netlify 代理
                if (!buffer) {
                    console.warn('[Font] 直连失败，尝试代理:', directErrMsg);
                    const proxyController = new AbortController();
                    const proxyTimeout = setTimeout(() => proxyController.abort(), 30000);
                    try {
                        const proxyResp = await fetch('/.netlify/functions/font-proxy', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ url: fontData.source }),
                            signal: proxyController.signal
                        });
                        clearTimeout(proxyTimeout);
                        if (!proxyResp.ok) {
                            const errBody = await proxyResp.json().catch(() => ({}));
                            const hint = errBody.hint ? `（${errBody.hint}）` : '';
                            this._lastFontLoadError = errBody.error
                                ? `代理失败: ${errBody.error}${hint}`
                                : `代理 HTTP ${proxyResp.status}（直连原因: ${directErrMsg}）`;
                            return false;
                        }
                        buffer = await proxyResp.arrayBuffer();
                    } catch (proxyErr) {
                        clearTimeout(proxyTimeout);
                        const proxyErrMsg = proxyErr.name === 'AbortError' ? '代理请求超时(30s)' : (proxyErr.message || '未知错误');
                        this._lastFontLoadError = `直连失败 (${directErrMsg})；代理也失败 (${proxyErrMsg})`;
                        return false;
                    }
                }

                // Phase C: 构造 FontFace（buffer 已通过魔数嗅探）
                try {
                    const fontFace = new FontFace(fontData.family, buffer);
                    await fontFace.load();
                    document.fonts.add(fontFace);
                    // 缓存到fontData对象（调用方负责saveCustomFonts）
                    fontData.cachedBuffer = buffer;
                    return 'cached';
                } catch (parseErr) {
                    this._lastFontLoadError = `字体文件解析失败: ${parseErr.message || '格式不受支持'}`;
                    return false;
                }
            }

            // file类型（base64）：直接用url()加载
            const fontFace = new FontFace(fontData.family, `url('${fontData.source.replace(/'/g, "\\'")}')`);
            await fontFace.load();
            document.fonts.add(fontFace);
            return true;
        } catch (error) {
            console.error('字体加载失败:', error);
            // 内层分支已写入精细错误时不覆盖
            this._lastFontLoadError = this._lastFontLoadError || (error.message || String(error));
            return false;
        }
    },

    // 字体魔数嗅探：4 字节判断是否为合法字体二进制（拒绝 HTML/CSS/纯文本伪装）
    // 覆盖：TTF(00 01 00 00) / OTF(OTTO) / WOFF(wOFF) / WOFF2(wOF2) / TTC(ttcf) / 老式 Mac TrueType(true) / PostScript(typ1)
    _looksLikeFont(buffer) {
        if (!buffer || buffer.byteLength < 4) return false;
        const view = new Uint8Array(buffer, 0, 4);
        const sig = String.fromCharCode(view[0], view[1], view[2], view[3]);
        if (sig === 'OTTO' || sig === 'wOFF' || sig === 'wOF2' || sig === 'ttcf' || sig === 'true' || sig === 'typ1') return true;
        if (view[0] === 0x00 && view[1] === 0x01 && view[2] === 0x00 && view[3] === 0x00) return true;
        return false;
    },

    async deleteFont(index) {
        if (confirm('确定要删除这个字体吗？')) {
            // 超出默认卡槽数时缩减数组，否则置空保留位置
            if (this.customFonts.length > this.maxSlots) {
                this.customFonts.splice(index, 1);
            } else {
                this.customFonts[index] = null;
            }
            await this.saveCustomFonts();
            this.initCustomSlots();
            vibrate();
        }
    },

    applyFont(fontFamily, fontName) {
        if (!fontFamily) {
            // 系统默认：清除内联样式，让 CSS 样式表的 font-family 生效（跟随系统字体）
            document.body.style.fontFamily = '';
            if (this.previewText) {
                this.previewText.style.fontFamily = '';
            }
            this.currentFont = null;
            AppDB.appSettings.delete('current-font');
        } else {
            // 自定义字体：用内联样式覆盖
            document.body.style.fontFamily = fontFamily;
            if (this.previewText) {
                this.previewText.style.fontFamily = fontFamily;
            }
            this.currentFont = { family: fontFamily, name: fontName };
            this.saveCurrentFont(fontFamily, fontName);
        }

        // 更新当前字体显示
        const currentFontName = document.getElementById('current-font-name');
        if (currentFontName) {
            currentFontName.textContent = fontName || '系统默认';
        }
    },

    initResetButton() {
        const resetBtn = document.getElementById('reset-font-btn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                this.applyFont('', '系统默认');
                
                // 重置选中状态
                document.querySelectorAll('.font-item').forEach(i => i.classList.remove('active'));
                document.querySelectorAll('.custom-font-slot').forEach(s => s.classList.remove('active'));
                document.querySelector('.font-item[data-font-id="system"]').classList.add('active');
                
                vibrate();
            });
        }
    },

    initAddSlotButton() {
        const btn = document.getElementById('add-font-slot-btn');
        if (btn) {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                this.customFonts.push(null);
                await this.saveCustomFonts();
                this.initCustomSlots();
                // 滚动到底部显示新卡槽
                const container = document.getElementById('custom-font-list');
                if (container) {
                    requestAnimationFrame(() => {
                        container.scrollTop = container.scrollHeight;
                    });
                }
                vibrate();
            });
        }
    },

    // ========== 全局字体设置 ==========
    GLOBAL_FONT_MAP: [
        [10, ['.change-icon-btn', '.reset-app-btn', '.chat-func-btn span', '.chat-func-popup-btn span', '.saved-persona-desc', '.liked-persona-age', '.persona-grid-wechat', '.rel-card-type-badge', '.rel-card-wechat-badge', '.worldbook-selector-desc', '.format-fix-collapse-arrow', '.format-fix-mindcard-badge']],
        [11, ['.icon-label', '.app-card-name', '.note-line', '.widget-date', '.reply-time', '.weather-source-info', '.frame-hint', '.tag', '.api-error-log-source', '.api-error-log-model', '.scheme-status', '.create-hint', '.worldbook-card-date', '.form-hint', '.avatar-hint-desc', '.rel-card-desc', '.rel-picker-hint', '.redpacket-footer', '.transfer-footer', '.emoji-manager-item-desc', '.format-fix-item-seq', '.format-fix-item-badge', '.format-fix-split-hint', '.global-font-hint']],
        [12, ['.home-nav-item span', '.setting-hint', '.status-bar', '.battery-text', '.widget-id', '.widget-location', '.location-text', '.chat-date', '.clear-logs-btn', '.api-error-log-time', '.slot-source', '.slot-btn', '.input-hint', '.detail-label', '.change-wallpaper-btn', '.wallpaper-card-header', '.wallpaper-placeholder', '.delete-wallpaper-btn', '.security-hint', '.password-label', '.optional-hint', '.reply-from', '.fp-log-time', '.fp-log-discovered', '.fp-app-item span:last-child', '.preset-item-detail', '.preset-empty-hint', '.preset-action-btn', '.worldbook-card-preview', '.entry-number', '.entry-comment', '.worldbook-hint', '.worldbook-checkbox-desc', '.relationship-entry-desc', '.hint-subtext', '.profile-bio', '.location-option-text p', '.location-distance-label', '.message-quote', '.quote-preview-label', '.bank-card-type', '.bank-card-balance', '.settings-item-info', '.message-dashed-frame', '.footprint-stat-label', '.rel-card-relation', '.rel-empty-hint', '.rel-type-modal-desc', '.trace-contact-desc', '.contact-detail-nickname', '.contact-detail-wechat-id', '.contact-detail-region', '.contact-detail-signature', '.saved-persona-name', '.liked-persona-name', '.global-font-value', '.global-font-hex', '.scheme-edit-btn', '.css-action-btn', '.chat-settings-btn']],
        [13, ['.section-subtitle', '.lock-password-error', '.settings-hint', '.password-input', '.save-password-btn', '.theme-option span:not(.check-mark)', '.css-label', '.css-code-editor', '.css-save-btn', '.file-name-display', '.size-label', '.view-all-logs-btn', '.preset-form-item label', '.replies-title', '.fp-contact-status', '.fp-log-detail', '.fp-list-card-sub', '.fp-attempts', '.worldbook-stats .stats-text', '.add-entry-btn', '.worldbook-selector-name', '.worldbook-empty-hint', '.avatar-hint-text', '.change-balance-label', '.change-desc', '.wallet-item-desc', '.expand-messages-btn', '.quote-preview-text', '.recalled-message-content', '.modal-subtitle', '.trace-preview', '.rel-tab-item', '.settings-header', '.section-content .form-group label', '.rel-edit-cat-pill', '.rel-edit-events-empty', '.rel-edit-add-event-btn', '.me-wechat-id', '.contact-detail-nickname', '.api-error-log-item', '.saved-persona-placeholder .placeholder-text', '.liked-persona-placeholder .placeholder-text', '.reset-font-btn']],
        [14, ['.setting-label', '.note-title', '.weather-location', '.lock-hint', '.connection-success-tip', '.setting-input', '.setting-textarea', '.slider-value', '.save-settings-btn', '.test-connection-btn', '.backup-btn', '.api-error-empty-tip', '.weather-expired-tip', '.forecast-day', '.forecast-temp', '.security-label', '.season-textarea-unified', '.letter-from', '.reply-content', '.letter-reply-btn', '.letter-close-btn', '.fp-empty-text', '.fp-unlock-hint', '.fp-list-card-body', '.fp-loading', '.css-input', '.file-upload-box .upload-text', '.worldbook-selector-text', '.worldbook-checkbox-name', '.hint-text', '.mode-label', '.form-group label', '.form-group textarea', '.modal-label', '.modal-input', '.modal-textarea', '.modal-btn-primary', '.friend-request-message', '.friend-request-btn', '.emoji-manage-btn', '.emoji-add-btn', '.emoji-add-option-btn span', '.call-status', '.call-message', '.call-input', '.card-count-badge', '.frame-label', '.scheme-name', '.preset-item-name', '.preset-form-item input', '.preset-save-btn', '.setting-select option', '.size-value', '.settings-input-number', '.settings-select', '.settings-input-small', '.call-option-text', '.rel-picker-name', '.switch-text', '.switch-text-small', '.text-edit-input', '.format-fix-mode-select', '.entry-keys-input', '.entry-content', '.switch-hint']],
        [15, ['.preview-text', '.font-name', '.slot-name', '.widget-name', '.lock-password-cancel', '.lock-password-reset', '.choice-btn', '.letter-text', '.fp-tab', '.fp-log-name', '.fp-list-card-title', '.multiselect-cancel-btn', '.multiselect-delete-btn', '.filter-option-name', '.worldbook-card-title', '.save-worldbook-btn', '.delete-worldbook-btn', '.delete-persona-btn', '.save-create-btn', '.search-wechat-input', '.search-wechat-btn', '.modal-btn-search', '.chat-modal-btn-secondary', '.divider-text', '.chat-input', '.delete-modal-btn', '.me-label', '.add-bank-card-btn', '.cover-option-text', '.contact-detail-btn', '.moments-entry-text', '.rel-card-name', '.rel-empty-text', '.rel-type-modal-label', '.rel-edit-save-btn', '.rel-edit-delete-btn', '.trace-contact-name', '.location-option-text h4', '.settings-left']],
        [16, ['.section-title', '.font-item', '.current-font-info span', '.save-settings-btn', '.fp-contact-name', '.search-result-name', '.friend-preview-name', '.friend-request-name', '.chat-window-title', '.multi-select-count', '.multi-select-delete-btn', '.multi-select-action-btn', '.file-remove-btn', '.modal-header h3', '.api-error-modal-header h3', '.preset-modal-header h3', '.delete-modal-text', '.call-duration', '.transfer-amount', '.wallet-item-title', '.bank-card-bank', '.bank-card-number', '.rel-type-modal-title', '.rel-picker-title', '.me-arrow-small', '.action-icon', '.call-type-title', '.multiselect-count', '.filter-check', '.contact-detail-name']],
        [18, ['.header-title', '.lock-date', '.weather-desc', '.detail-value', '.fp-unlock-name', '.fp-contact-arrow', '.fp-risk-icon', '.profile-name', '.settings-arrow', '.worldbook-selector-arrow', '.entry-delete-btn', '.preset-modal-close', '.rel-card-intimacy', '.trace-bottom-deco span', '.trace-contact-arrow', '.me-nickname', '.change-title', '.wallet-arrow']],
        [20, ['.lock-password-title', '.es-detail-refresh-btn', '.forecast-emoji', '.modal-header h2', '.call-type-close', '.moments-entry-arrow', '.bank-card-balance-amount', '.add-bank-card-btn .add-icon', '.me-arrow', '.rel-card-avatar', '.rel-edit-target-avatar']],
        [22, ['.widget-time', '.slot-icon', '.numpad-key.numpad-delete', '.rel-edit-intimacy-value']],
        [24, ['.modal-close', '.call-name', '.location-distance-value', '.me-icon', '.cover-option-icon']],
        [28, ['.back-btn', '.numpad-key', '.fp-numpad-btn', '.relationship-entry-icon', '.action-btn', '.fp-app-box', '.trace-back-btn', '.footprint-stat-number']],
        [32, ['.icon-emoji', '.plus-icon']],
        [42, ['.change-balance-amount']],
        [52, ['.weather-temp']]
    ],

    async initGlobalFontControls() {
        // 注入字号偏移样式表
        this._injectFontOffsetStylesheet();

        const offsetSlider = document.getElementById('global-font-offset');
        const offsetValue = document.getElementById('global-font-offset-value');
        const colorPicker = document.getElementById('global-font-color');
        const colorValue = document.getElementById('global-font-color-value');
        const colorReset = document.getElementById('global-font-color-reset');
        if (!offsetSlider || !colorPicker) return;

        // 加载已保存的值
        try {
            const offsetRecord = await AppDB.appSettings.get('global_font_offset');
            if (offsetRecord?.value !== undefined) {
                const offset = parseInt(offsetRecord.value) || 0;
                offsetSlider.value = offset;
                offsetValue.textContent = (offset >= 0 ? '+' : '') + offset + 'px';
                this.applyGlobalFontOffset(offset);
            }
            const colorRecord = await AppDB.appSettings.get('global_font_color');
            if (colorRecord?.value) {
                colorPicker.value = colorRecord.value;
                colorValue.textContent = colorRecord.value;
                this.applyGlobalFontColor(colorRecord.value);
            }
        } catch (e) {
            console.error('加载全局字体设置失败:', e);
        }

        // 字号偏移滑块
        offsetSlider.addEventListener('input', () => {
            const offset = parseInt(offsetSlider.value);
            offsetValue.textContent = (offset >= 0 ? '+' : '') + offset + 'px';
            this.applyGlobalFontOffset(offset);
        });
        offsetSlider.addEventListener('change', async () => {
            const offset = parseInt(offsetSlider.value);
            try {
                await AppDB.appSettings.put({ key: 'global_font_offset', value: offset });
            } catch (e) {}
            vibrate();
        });

        // 颜色选择器
        colorPicker.addEventListener('input', () => {
            colorValue.textContent = colorPicker.value;
            this.applyGlobalFontColor(colorPicker.value);
        });
        colorPicker.addEventListener('change', async () => {
            try {
                await AppDB.appSettings.put({ key: 'global_font_color', value: colorPicker.value });
            } catch (e) {}
            vibrate();
        });

        // 颜色重置按钮
        colorReset.addEventListener('click', async () => {
            colorPicker.value = '#333333';
            colorValue.textContent = '#333333';
            this.applyGlobalFontColor('#333333');
            try {
                await AppDB.appSettings.delete('global_font_color');
            } catch (e) {}
            vibrate();
        });
    },

    _injectFontOffsetStylesheet() {
        let style = document.getElementById('global-font-offset-style');
        if (style) return; // 已注入
        style = document.createElement('style');
        style.id = 'global-font-offset-style';
        let css = '';
        for (const [baseSize, selectors] of this.GLOBAL_FONT_MAP) {
            const selectorStr = selectors.map(s => `.screen-content ${s}`).join(',');
            css += `${selectorStr}{font-size:calc(${baseSize}px + var(--font-offset,0px))!important}\n`;
        }
        style.textContent = css;
        document.head.appendChild(style);
    },

    applyGlobalFontOffset(offset) {
        const screenContent = document.querySelector('.screen-content');
        if (screenContent) {
            screenContent.style.setProperty('--font-offset', offset + 'px');
        }
        // 同步更新预览文字
        const previewText = document.getElementById('preview-text');
        if (previewText) {
            previewText.style.fontSize = offset !== 0 ? `calc(15px + ${offset}px)` : '';
        }
    },

    applyGlobalFontColor(color) {
        let style = document.getElementById('global-font-color-style');
        // 同步更新预览文字
        const previewText = document.getElementById('preview-text');
        if (!color || color === '#333333') {
            if (style) style.remove();
            if (previewText) previewText.style.color = '';
            return;
        }
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
        if (previewText) previewText.style.color = color;
        if (!style) {
            style = document.createElement('style');
            style.id = 'global-font-color-style';
            document.head.appendChild(style);
        }
        const selectors = this.GLOBAL_FONT_MAP.flatMap(([_, sels]) =>
            sels.map(s => `.screen-content ${s}`)
        ).join(',');
        style.textContent = `${selectors}{color:${color}!important}`;
    }
};

// 壁纸管理系统
const WallpaperManager = {
    currentWallpaper: null,

    async init() {
        await this.loadWallpaper();
        this.initChangeButton();
        this.initModal();
    },

    async loadWallpaper() {
        const record = await AppDB.appSettings.get('custom-wallpaper');
        if (record) {
            const wallpaperData = record.value;
            this.applyWallpaper(wallpaperData.source);
            this.currentWallpaper = wallpaperData;
            this.toggleDeleteButton(true);
        }
    },

    async saveWallpaper(source, type) {
        const wallpaperData = { source, type };
        await AppDB.appSettings.put({ key: 'custom-wallpaper', value: wallpaperData });
        this.currentWallpaper = wallpaperData;
        this.toggleDeleteButton(true);
    },

    async deleteWallpaper() {
        if (confirm('确定要删除当前壁纸吗？')) {
            await AppDB.appSettings.delete('custom-wallpaper');
            this.currentWallpaper = null;
            
            // 清除主屏幕壁纸
            const wallpaperElement = document.querySelector('.wallpaper');
            if (wallpaperElement) {
                wallpaperElement.style.backgroundImage = '';
            }
            
            // 恢复预览占位符
            const preview = document.getElementById('wallpaper-preview');
            if (preview) {
                preview.innerHTML = '<div class="wallpaper-placeholder">当前壁纸</div>';
            }
            
            this.toggleDeleteButton(false);
            vibrate();
        }
    },

    toggleDeleteButton(show) {
        const deleteBtn = document.getElementById('delete-wallpaper-btn');
        if (deleteBtn) {
            deleteBtn.style.display = show ? 'block' : 'none';
        }
    },

    initChangeButton() {
        const changeBtn = document.getElementById('change-wallpaper-btn');
        if (changeBtn) {
            changeBtn.addEventListener('click', () => {
                this.openModal();
                vibrate();
            });
        }

        const deleteBtn = document.getElementById('delete-wallpaper-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                this.deleteWallpaper();
            });
        }
    },

    openModal() {
        const modal = document.getElementById('wallpaper-modal');
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 清空表单
        document.getElementById('wallpaper-url').value = '';
        document.getElementById('wallpaper-file').value = '';
        document.getElementById('wallpaper-file-info').style.display = 'none';
    },

    closeModal() {
        const modal = document.getElementById('wallpaper-modal');
        modal.style.display = 'none';
    },

    initModal() {
        const modal = document.getElementById('wallpaper-modal');
        if (!modal) return;

        const overlay = modal.querySelector('.modal-overlay');
        const modalContent = modal.querySelector('.modal-content');
        const closeBtn = document.getElementById('close-wallpaper-modal');
        const cancelBtn = document.getElementById('cancel-wallpaper');
        const confirmBtn = document.getElementById('confirm-wallpaper');

        // 关闭按钮
        closeBtn.addEventListener('click', () => this.closeModal());
        cancelBtn.addEventListener('click', () => this.closeModal());
        
        // 点击modal容器或overlay关闭
        modal.addEventListener('click', (e) => {
            if (e.target === modal || e.target === overlay) {
                this.closeModal();
            }
        });
        
        // 防止modal-content的点击事件冒泡
        if (modalContent) {
            modalContent.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        }

        // 导入方式切换
        const sourceOptions = modal.querySelectorAll('.source-option');
        sourceOptions.forEach(option => {
            option.addEventListener('click', () => {
                sourceOptions.forEach(o => o.classList.remove('active'));
                option.classList.add('active');

                const type = option.dataset.type;
                if (type === 'url') {
                    modal.querySelector('.wallpaper-url-group').style.display = 'block';
                    modal.querySelector('.wallpaper-file-group').style.display = 'none';
                } else {
                    modal.querySelector('.wallpaper-url-group').style.display = 'none';
                    modal.querySelector('.wallpaper-file-group').style.display = 'block';
                }
                vibrate();
            });
        });

        // 文件上传
        const fileInput = document.getElementById('wallpaper-file');
        const uploadArea = document.getElementById('wallpaper-upload-area');
        const fileInfo = document.getElementById('wallpaper-file-info');

        uploadArea.addEventListener('click', () => {
            fileInput.click();
            vibrate();
        });

        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                fileInfo.style.display = 'flex';
                fileInfo.querySelector('.file-name-display').textContent = file.name;
            }
        });

        fileInfo.querySelector('.file-remove-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            fileInput.value = '';
            fileInfo.style.display = 'none';
            vibrate();
        });

        // 确认应用
        confirmBtn.addEventListener('click', () => this.confirmWallpaper());
    },

    async confirmWallpaper() {
        const activeOption = document.querySelector('#wallpaper-modal .source-option.active');
        const type = activeOption ? activeOption.dataset.type : 'url';

        if (type === 'url') {
            const url = document.getElementById('wallpaper-url').value.trim();
            if (!url) {
                alert('请输入图片URL');
                return;
            }

            // 验证URL是否为有效图片
            const img = new Image();
            img.onload = () => {
                this.applyWallpaper(url);
                this.saveWallpaper(url, 'url');
                this.closeModal();
                vibrate();
            };
            img.onerror = () => {
                alert('图片加载失败，请检查URL是否正确');
            };
            img.src = url;

        } else {
            const fileInput = document.getElementById('wallpaper-file');
            const file = fileInput.files[0];

            if (!file) {
                alert('请选择图片文件');
                return;
            }

            // 读取文件为Base64
            try {
                const dataUrl = await compressImageFile(file, 1200, 0.8);
                this.applyWallpaper(dataUrl);
                this.saveWallpaper(dataUrl, 'file');
                this.closeModal();
                vibrate();
            } catch (err) {
                alert('文件读取或处理失败');
            }
        }
    },

    applyWallpaper(imageSource) {
        // 应用到主屏幕
        const wallpaperElement = document.querySelector('.wallpaper');
        if (wallpaperElement) {
            wallpaperElement.style.backgroundImage = `url(${imageSource})`;
            wallpaperElement.style.backgroundSize = 'cover';
            wallpaperElement.style.backgroundPosition = 'center';
        }

        // 更新预览
        const preview = document.getElementById('wallpaper-preview');
        if (preview) {
            const existingImg = preview.querySelector('img');
            if (existingImg) {
                existingImg.src = imageSource;
            } else {
                preview.innerHTML = `<img src="${imageSource}" alt="壁纸预览">`;
            }
        }
    }
};

// 锁屏管理系统
const LockScreenManager = {
    isLocked: true,
    startY: 0,
    currentY: 0,
    isDragging: false,
    passwordInput: '',
    lastHiddenTime: 0,
    passwordPanelVisible: false,

    init() {
        this.loadLockWallpaper();
        this.loadLockScreenSettings();
        this.initUnlock();
        this.initLockTime();
        this.initLockWallpaperButtons();
        this.initLockWallpaperModal();
        this.initSecuritySettings();
        this.initPasswordPanel();
        this.initAutoRelock();
        
        // 定时更新锁屏时间（每秒）— 注册到 AppLifecycle，挂后台时暂停
        this._lockTimeTimer = setInterval(() => this.updateLockTime(), 1000);
        if (typeof AppLifecycle !== 'undefined') {
            AppLifecycle.onHidden(() => {
                if (this._lockTimeTimer) {
                    clearInterval(this._lockTimeTimer);
                    this._lockTimeTimer = null;
                }
            });
            AppLifecycle.onVisible(() => {
                if (!this._lockTimeTimer) {
                    try { this.updateLockTime(); } catch (e) {}
                    this._lockTimeTimer = setInterval(() => this.updateLockTime(), 1000);
                }
            });
        }
    },

    async loadLockScreenSettings() {
        const record = await AppDB.appSettings.get('lock-screen-enabled');
        const enabled = record?.value;
        const lockScreen = document.getElementById('lock-screen');
        
        // 只有在设置中禁用锁屏功能时才隐藏
        if (enabled === 'false' || enabled === false) {
            if (lockScreen) {
                lockScreen.classList.add('hidden');
                this.isLocked = false;
            }
        }
    },

    async initSecuritySettings() {
        const toggle = document.getElementById('lock-screen-toggle');
        const passwordSetting = document.getElementById('password-setting');
        const saveBtn = document.getElementById('save-password-btn');
        const passwordInput = document.getElementById('lock-screen-password');

        if (!toggle || !passwordSetting) return;

        // 加载保存的设置
        const enabledRecord = await AppDB.appSettings.get('lock-screen-enabled');
        const passwordRecord = await AppDB.appSettings.get('lock-screen-password');
        const enabled = enabledRecord?.value;
        const savedPassword = passwordRecord?.value;
        
        if (enabled === 'false' || enabled === false) {
            toggle.checked = false;
            passwordSetting.classList.add('hidden');
        }

        if (savedPassword) {
            passwordInput.value = savedPassword;
        }

        // 监听开关
        toggle.addEventListener('change', async (e) => {
            const isEnabled = e.target.checked;
            await AppDB.appSettings.put({ key: 'lock-screen-enabled', value: isEnabled });
            
            if (isEnabled) {
                passwordSetting.classList.remove('hidden');
                // 启用时显示锁屏
                const lockScreen = document.getElementById('lock-screen');
                if (lockScreen && lockScreen.classList.contains('hidden')) {
                    lockScreen.classList.remove('hidden');
                    this.isLocked = true;
                }
            } else {
                passwordSetting.classList.add('hidden');
                // 禁用时隐藏锁屏
                const lockScreen = document.getElementById('lock-screen');
                if (lockScreen && !lockScreen.classList.contains('hidden')) {
                    lockScreen.classList.add('hidden');
                    this.isLocked = false;
                }
            }
            vibrate();
        });

        // 保存密码
        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                const password = passwordInput.value.trim();
                if (password && !/^\d{4}$/.test(password)) {
                    alert('密码必须是4位数字');
                    return;
                }
                await AppDB.appSettings.put({ key: 'lock-screen-password', value: password });
                alert(password ? '密码已保存' : '密码已清除（无密码）');
                vibrate();
            });
        }

        // 生物识别开关初始化（仅APK可见）
        const biometricOption = document.getElementById('biometric-option');
        const biometricToggle = document.getElementById('biometric-lock-toggle');
        if (biometricOption && biometricToggle && window.AndroidNative) {
            biometricOption.style.display = 'flex';
            
            const bioRecord = await AppDB.appSettings.get('biometric-lock-enabled');
            if (bioRecord?.value === true || bioRecord?.value === 'true') {
                biometricToggle.checked = true;
            }
            
            biometricToggle.addEventListener('change', async (e) => {
                await AppDB.appSettings.put({ 
                    key: 'biometric-lock-enabled', 
                    value: e.target.checked 
                });
                vibrate();
            });
        }
    },

    initLockTime() {
        this.updateLockTime();
    },

    updateLockTime() {
        const now = new Date();
        const hours = String(now.getHours()).padStart(2, '0');
        const minutes = String(now.getMinutes()).padStart(2, '0');
        
        const lockHours = document.getElementById('lock-hours');
        if (lockHours) {
            lockHours.textContent = `${hours}:${minutes}`;
        }

        const lockDate = document.getElementById('lock-date');
        if (lockDate) {
            const month = now.getMonth() + 1;
            const date = now.getDate();
            const weekDays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
            const weekDay = weekDays[now.getDay()];
            lockDate.textContent = `${month}月${date}日 ${weekDay}`;
        }
    },

    initUnlock() {
        const lockScreen = document.getElementById('lock-screen');
        const unlockBar = document.getElementById('lock-unlock-bar');
        const slider = document.getElementById('unlock-slider');

        if (!lockScreen || !unlockBar || !slider) {
            console.error('锁屏元素未找到:', { lockScreen: !!lockScreen, unlockBar: !!unlockBar, slider: !!slider });
            return;
        }

        // 调试日志已移除

        // 绑定鼠标事件
        const handleMouseDown = (e) => {
        // 调试日志已移除
            e.preventDefault();
            this.startDrag(e);
        };

        const handleTouchStart = (e) => {
        // 调试日志已移除
            e.preventDefault();
            this.startDrag(e.touches[0]);
        };

        const handleMouseMove = (e) => {
            this.onDrag(e);
        };

        const handleTouchMove = (e) => {
            this.onDrag(e.touches[0]);
        };

        const handleMouseUp = () => {
            this.endDrag();
        };

        const handleTouchEnd = () => {
            this.endDrag();
        };

        // 在解锁条上绑定事件
        unlockBar.addEventListener('mousedown', handleMouseDown);
        unlockBar.addEventListener('touchstart', handleTouchStart, { passive: false });
        
        // 在整个锁屏overlay上也绑定事件，增加触摸区域
        const lockOverlay = document.querySelector('.lock-screen-overlay');
        if (lockOverlay) {
            lockOverlay.addEventListener('mousedown', handleMouseDown);
            lockOverlay.addEventListener('touchstart', handleTouchStart, { passive: false });
        }
        
        // 绑定全局移动和释放事件
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('touchmove', handleTouchMove, { passive: false });
        
        document.addEventListener('mouseup', handleMouseUp);
        document.addEventListener('touchend', handleTouchEnd);

        // 调试日志已移除
    },

    startDrag(e) {
        if (this.passwordPanelVisible) return;
        this.isDragging = true;
        this.startY = e.clientY || e.pageY;
        this.currentY = this.startY;
    },

    onDrag(e) {
        if (!this.isDragging) return;
        
        this.currentY = e.clientY || e.pageY;
        const deltaY = this.startY - this.currentY;
        
        // 调试日志已移除
        
        if (deltaY > 0) {
            const slider = document.getElementById('unlock-slider');
            const maxMove = 200;
            const moveDistance = Math.min(deltaY, maxMove);
            
            if (slider) {
                slider.style.transform = `translateY(-${moveDistance}px)`;
                slider.style.opacity = 1 - (moveDistance / maxMove) * 0.5;
            }
        }
    },

    async endDrag() {
        if (!this.isDragging) return;
        
        const deltaY = this.startY - this.currentY;
        const slider = document.getElementById('unlock-slider');
        
        if (deltaY > 150) {
            const hasPassword = await this.hasPassword();
            if (hasPassword) {
                // 先尝试 APK 生物识别
                if (await this.tryBiometricUnlock()) {
                    this.unlock();
                } else {
                    this.showPasswordPanel();
                }
            } else {
                this.unlock();
            }
        } else {
            if (slider) {
                slider.style.transform = '';
                slider.style.opacity = '';
            }
        }
        
        this.isDragging = false;
    },

    unlock() {
        const lockScreen = document.getElementById('lock-screen');
        if (lockScreen) {
            lockScreen.classList.add('unlocking');
            setTimeout(() => {
                lockScreen.classList.add('hidden');
                lockScreen.classList.remove('unlocking');
                this.isLocked = false;
                
                // 解锁后重建天气效果，避免雨滴积攒
                if (window.DynamicWeatherManager && window.DynamicWeatherManager.isEnabled) {
                    window.DynamicWeatherManager.updateWeatherEffect();
                }
            }, 300);
        }
    },

    lock() {
        const lockScreen = document.getElementById('lock-screen');
        if (lockScreen) {
            lockScreen.classList.remove('hidden');
            lockScreen.classList.remove('unlocking');
            this.isLocked = true;
            this.updateLockTime();
            
            // 重置密码面板
            this.hidePasswordPanel();
            
            // 重置滑块
            const slider = document.getElementById('unlock-slider');
            if (slider) {
                slider.style.transform = '';
                slider.style.opacity = '';
            }
        }
    },

    // 检查是否设置了密码
    async hasPassword() {
        const record = await AppDB.appSettings.get('lock-screen-password');
        return !!(record?.value);
    },

    // 显示密码面板
    showPasswordPanel() {
        const panel = document.getElementById('lock-password-panel');
        if (panel) {
            panel.classList.add('active');
            this.passwordPanelVisible = true;
            this.passwordInput = '';
            this.updatePasswordDots();
            const error = document.getElementById('lock-password-error');
            if (error) error.textContent = '';
        }
    },

    // 隐藏密码面板
    hidePasswordPanel() {
        const panel = document.getElementById('lock-password-panel');
        if (panel) {
            panel.classList.remove('active');
            this.passwordPanelVisible = false;
            this.passwordInput = '';
            this.updatePasswordDots();
        }
    },

    // 更新圆点状态
    updatePasswordDots() {
        const dots = document.querySelectorAll('#lock-password-dots .password-dot');
        dots.forEach((dot, i) => {
            dot.classList.toggle('filled', i < this.passwordInput.length);
        });
    },

    // 初始化密码面板事件
    initPasswordPanel() {
        const numpad = document.getElementById('lock-numpad');
        if (!numpad) return;
        
        numpad.addEventListener('click', (e) => {
            const key = e.target.closest('.numpad-key');
            if (!key) return;
            
            const value = key.dataset.key;
            if (!value) return;
            
            vibrate();
            
            if (value === 'delete') {
                if (this.passwordInput.length > 0) {
                    this.passwordInput = this.passwordInput.slice(0, -1);
                    this.updatePasswordDots();
                }
            } else {
                if (this.passwordInput.length < 4) {
                    this.passwordInput += value;
                    this.updatePasswordDots();
                    
                    // 满4位自动验证
                    if (this.passwordInput.length === 4) {
                        setTimeout(() => this.verifyPassword(), 150);
                    }
                }
            }
        });
        
        // 取消按钮
        const cancelBtn = document.getElementById('lock-password-cancel');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                vibrate();
                this.hidePasswordPanel();
                // 重置滑块
                const slider = document.getElementById('unlock-slider');
                if (slider) {
                    slider.style.transform = '';
                    slider.style.opacity = '';
                }
            });
        }

        // 忘记密码（还原）按钮
        const resetBtn = document.getElementById('lock-password-reset');
        if (resetBtn) {
            resetBtn.addEventListener('click', async () => {
                vibrate();
                if (confirm('确认还原？这将清除锁屏密码，直接解锁进入主屏幕。')) {
                    await AppDB.appSettings.put({ key: 'lock-screen-password', value: '' });
                    const pwdInput = document.getElementById('lock-screen-password');
                    if (pwdInput) pwdInput.value = '';
                    this.hidePasswordPanel();
                    this.unlock();
                }
            });
        }
    },

    // 验证密码
    async verifyPassword() {
        const record = await AppDB.appSettings.get('lock-screen-password');
        const savedPassword = record?.value || '';
        
        if (this.passwordInput === savedPassword) {
            this.hidePasswordPanel();
            this.unlock();
        } else {
            const dotsContainer = document.getElementById('lock-password-dots');
            const error = document.getElementById('lock-password-error');
            if (dotsContainer) {
                dotsContainer.classList.add('shake');
                setTimeout(() => dotsContainer.classList.remove('shake'), 400);
            }
            if (error) error.textContent = '密码错误，请重试';
            
            setTimeout(() => {
                this.passwordInput = '';
                this.updatePasswordDots();
            }, 400);
        }
    },

    // 初始化自动重锁（30秒后台重锁）
    initAutoRelock() {
        // Web 端：visibilitychange
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.lastHiddenTime = Date.now();
            } else if (document.visibilityState === 'visible') {
                this.checkAutoRelock();
            }
        });
        
        // APK 端：app-pause / app-resume
        window.addEventListener('app-pause', () => {
            this.lastHiddenTime = Date.now();
        });
        window.addEventListener('app-resume', () => {
            this.checkAutoRelock();
        });
    },

    // 检查是否需要自动重锁
    async checkAutoRelock() {
        if (this.isLocked) return;
        
        const elapsed = Date.now() - this.lastHiddenTime;
        if (elapsed < 30000) return;
        
        const record = await AppDB.appSettings.get('lock-screen-enabled');
        const enabled = record?.value;
        if (enabled === 'false' || enabled === false) return;
        
        this.lock();
    },

    // 尝试生物识别解锁（仅APK）
    async tryBiometricUnlock() {
        if (!window.NativeApp || !window.NativeApp.authenticateBiometric) return false;
        
        const record = await AppDB.appSettings.get('biometric-lock-enabled');
        if (record?.value !== true && record?.value !== 'true') return false;
        
        try {
            const result = await window.NativeApp.authenticateBiometric();
            return result === true;
        } catch (e) {
            return false;
        }
    },

    async loadLockWallpaper() {
        const record = await AppDB.appSettings.get('lock-screen-wallpaper');
        if (record) {
            const wallpaperData = record.value;
            this.applyLockWallpaper(wallpaperData.source);
            this.toggleDeleteButton(true);
        }
    },

    async saveLockWallpaper(source, type) {
        const wallpaperData = { source, type };
        await AppDB.appSettings.put({ key: 'lock-screen-wallpaper', value: wallpaperData });
        this.toggleDeleteButton(true);
    },

    async deleteLockWallpaper() {
        if (confirm('确定要删除锁屏壁纸吗？')) {
            await AppDB.appSettings.delete('lock-screen-wallpaper');
            
            const lockWallpaper = document.getElementById('lock-screen-wallpaper');
            if (lockWallpaper) {
                lockWallpaper.style.backgroundImage = '';
                lockWallpaper.style.background = '#ffffff';
            }
            
            const preview = document.getElementById('lock-wallpaper-preview');
            if (preview) {
                preview.innerHTML = '<div class="wallpaper-placeholder">当前锁屏壁纸</div>';
            }
            
            this.toggleDeleteButton(false);
            vibrate();
        }
    },

    toggleDeleteButton(show) {
        const deleteBtn = document.getElementById('delete-lock-wallpaper-btn');
        if (deleteBtn) {
            deleteBtn.style.display = show ? 'block' : 'none';
        }
    },

    initLockWallpaperButtons() {
        const changeBtn = document.getElementById('change-lock-wallpaper-btn');
        if (changeBtn) {
            changeBtn.addEventListener('click', () => {
                this.openLockWallpaperModal();
                vibrate();
            });
        }

        const deleteBtn = document.getElementById('delete-lock-wallpaper-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                this.deleteLockWallpaper();
            });
        }
    },

    openLockWallpaperModal() {
        const modal = document.getElementById('lock-wallpaper-modal');
        if (modal) {
            modal.style.display = 'flex';
            
            // 强制设置 modal-content 的样式以修复透明度问题
            const modalContent = modal.querySelector('.modal-content');
            if (modalContent) {
                modalContent.style.opacity = '1';
                modalContent.style.transform = 'translateY(0)';
            }
            
            document.getElementById('lock-wallpaper-url').value = '';
            document.getElementById('lock-wallpaper-file').value = '';
            document.getElementById('lock-wallpaper-file-info').style.display = 'none';
        }
    },

    closeLockWallpaperModal() {
        const modal = document.getElementById('lock-wallpaper-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    },

    initLockWallpaperModal() {
        const modal = document.getElementById('lock-wallpaper-modal');
        if (!modal) return;

        const overlay = modal.querySelector('.modal-overlay');
        const modalContent = modal.querySelector('.modal-content');
        const closeBtn = document.getElementById('close-lock-wallpaper-modal');
        const cancelBtn = document.getElementById('cancel-lock-wallpaper');
        const confirmBtn = document.getElementById('confirm-lock-wallpaper');

        closeBtn.addEventListener('click', () => this.closeLockWallpaperModal());
        cancelBtn.addEventListener('click', () => this.closeLockWallpaperModal());
        
        // 点击modal容器或overlay关闭
        modal.addEventListener('click', (e) => {
            if (e.target === modal || e.target === overlay) {
                this.closeLockWallpaperModal();
            }
        });
        
        // 防止modal-content的点击事件冒泡
        if (modalContent) {
            modalContent.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        }

        const sourceOptions = modal.querySelectorAll('.source-option');
        sourceOptions.forEach(option => {
            option.addEventListener('click', () => {
                sourceOptions.forEach(o => o.classList.remove('active'));
                option.classList.add('active');

                const type = option.dataset.type;
                if (type === 'url') {
                    modal.querySelector('.lock-wallpaper-url-group').style.display = 'block';
                    modal.querySelector('.lock-wallpaper-file-group').style.display = 'none';
                } else {
                    modal.querySelector('.lock-wallpaper-url-group').style.display = 'none';
                    modal.querySelector('.lock-wallpaper-file-group').style.display = 'block';
                }
                vibrate();
            });
        });

        const fileInput = document.getElementById('lock-wallpaper-file');
        const uploadArea = document.getElementById('lock-wallpaper-upload-area');
        const fileInfo = document.getElementById('lock-wallpaper-file-info');

        uploadArea.addEventListener('click', () => {
            fileInput.click();
            vibrate();
        });

        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                fileInfo.style.display = 'flex';
                fileInfo.querySelector('.file-name-display').textContent = file.name;
            }
        });

        fileInfo.querySelector('.file-remove-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            fileInput.value = '';
            fileInfo.style.display = 'none';
            vibrate();
        });

        confirmBtn.addEventListener('click', () => this.confirmLockWallpaper());
    },

    async confirmLockWallpaper() {
        const activeOption = document.querySelector('#lock-wallpaper-modal .source-option.active');
        const type = activeOption ? activeOption.dataset.type : 'url';

        if (type === 'url') {
            const url = document.getElementById('lock-wallpaper-url').value.trim();
            if (!url) {
                alert('请输入图片URL');
                return;
            }

            const img = new Image();
            img.onload = () => {
                this.applyLockWallpaper(url);
                this.saveLockWallpaper(url, 'url');
                this.closeLockWallpaperModal();
                vibrate();
            };
            img.onerror = () => {
                alert('图片加载失败，请检查URL是否正确');
            };
            img.src = url;

        } else {
            const fileInput = document.getElementById('lock-wallpaper-file');
            const file = fileInput.files[0];

            if (!file) {
                alert('请选择图片文件');
                return;
            }

            try {
                const dataUrl = await compressImageFile(file, 1200, 0.8);
                this.applyLockWallpaper(dataUrl);
                this.saveLockWallpaper(dataUrl, 'file');
                this.closeLockWallpaperModal();
                vibrate();
            } catch (err) {
                alert('文件读取或处理失败');
            }
        }
    },

    applyLockWallpaper(imageSource) {
        const lockWallpaper = document.getElementById('lock-screen-wallpaper');
        if (lockWallpaper) {
            lockWallpaper.style.backgroundImage = `url(${imageSource})`;
            lockWallpaper.style.backgroundSize = 'cover';
            lockWallpaper.style.backgroundPosition = 'center';
        }

        const preview = document.getElementById('lock-wallpaper-preview');
        if (preview) {
            const existingImg = preview.querySelector('img');
            if (existingImg) {
                existingImg.src = imageSource;
            } else {
                preview.innerHTML = `<img src="${imageSource}" alt="锁屏壁纸预览">`;
            }
        }
    }
};

// 主题模式切换
const themeOptions = document.querySelectorAll('.theme-option');
themeOptions.forEach(option => {
    option.addEventListener('click', function() {
        themeOptions.forEach(o => o.classList.remove('active'));
        this.classList.add('active');
        
        const theme = this.getAttribute('data-theme');
        const phoneFrame = document.querySelector('.phone-frame');
        
        if (theme === 'dark') {
            phoneFrame.classList.add('night-mode');
            AppDB.appSettings.put({ key: 'theme-mode', value: 'dark' });
        } else {
            phoneFrame.classList.remove('night-mode');
            AppDB.appSettings.put({ key: 'theme-mode', value: 'light' });
        }
        
        vibrate();
    });
});

// 加载保存的主题模式
async function loadThemeMode() {
    const themeRecord = await AppDB.appSettings.get('theme-mode');
    const savedTheme = themeRecord?.value;
    const phoneFrame = document.querySelector('.phone-frame');
    
    if (savedTheme === 'dark' && phoneFrame) {
        phoneFrame.classList.add('night-mode');
        const darkOption = document.querySelector('.theme-option[data-theme="dark"]');
        const lightOption = document.querySelector('.theme-option[data-theme="light"]');
        if (darkOption && lightOption) {
            lightOption.classList.remove('active');
            darkOption.classList.add('active');
        }
    }
}

// 配色方案切换
const colorItems = document.querySelectorAll('.color-item');
colorItems.forEach(item => {
    item.addEventListener('click', function() {
        colorItems.forEach(i => i.classList.remove('active'));
        this.classList.add('active');
        
        const color = this.getAttribute('data-color');
        const wallpaper = document.querySelector('.wallpaper');
        const navItems = document.querySelectorAll('.nav-item.active span');
        
        // 更新壁纸颜色
        if (wallpaper) {
            wallpaper.style.background = this.querySelector('.color-circle').style.background;
        }
        
        vibrate();
    });
});

// 主屏多页面滑动切?
let currentHomePageIndex = 0;
const homePagesContainer = document.getElementById('home-pages');
const homePages = document.querySelectorAll('.home-page');
const indicators = document.querySelectorAll('.indicator');

let touchStartX = 0;
let touchEndX = 0;
let touchStartY = 0;
let touchEndY = 0;

const screenContent = document.querySelector('.screen-content');
const wallpaper = document.querySelector('.wallpaper');

// 为主屏壁纸区域添加滑动事?
if (wallpaper) {
    wallpaper.addEventListener('touchstart', e => {
        touchStartX = e.changedTouches[0].clientX;
        touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });

    wallpaper.addEventListener('touchend', e => {
        touchEndX = e.changedTouches[0].clientX;
        touchEndY = e.changedTouches[0].clientY;
        handleHomeSwipe();
    }, { passive: true });

    let isMouseDown = false;
    let isLongPress = false;
    let longPressTimer = null;

    wallpaper.addEventListener('mousedown', e => {
        isMouseDown = true;
        isLongPress = false;
        touchStartX = e.clientX;
        touchStartY = e.clientY;
        longPressTimer = setTimeout(() => {
            isLongPress = true;
        }, 300);
    });

    wallpaper.addEventListener('mousemove', e => {
        if (!isMouseDown) return;
        e.preventDefault();
    });

    wallpaper.addEventListener('mouseup', e => {
        if (!isMouseDown) return;
        isMouseDown = false;
        clearTimeout(longPressTimer);
        
        if (isLongPress) {
            touchEndX = e.clientX;
            touchEndY = e.clientY;
            handleHomeSwipe();
        }
    });

    wallpaper.addEventListener('mouseleave', e => {
        if (!isMouseDown) return;
        isMouseDown = false;
        clearTimeout(longPressTimer);
        
        if (isLongPress) {
            touchEndX = e.clientX;
            touchEndY = e.clientY;
            handleHomeSwipe();
        }
    });
}

// 已移除: 滑动返回功能 - 所有页面返回必须通过返回按钮

// 处理主屏滑动
function handleHomeSwipe() {
    const swipeThreshold = 50;
    const diffX = touchEndX - touchStartX;
    const diffY = touchEndY - touchStartY;
    
    // 判断是否为横向滑动（横向移动大于纵向移动?
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > swipeThreshold) {
        if (diffX < 0) {
            // 向左滑动 - 下一?
            if (currentHomePageIndex < homePages.length - 1) {
                currentHomePageIndex++;
                updateHomePage();
                vibrate();
            }
        } else {
            // 向右滑动 - 上一?
            if (currentHomePageIndex > 0) {
                currentHomePageIndex--;
                updateHomePage();
                vibrate();
            }
        }
    }
}

function updateHomePage() {
    // 更新容器位置
    const translateX = -currentHomePageIndex * 100;
    homePagesContainer.style.transform = `translateX(${translateX}%)`;
    
    // 更新指示?
    indicators.forEach((indicator, index) => {
        if (index === currentHomePageIndex) {
            indicator.classList.add('active');
        } else {
            indicator.classList.remove('active');
        }
    });
    
    // 更新页面状?
    homePages.forEach((page, index) => {
        if (index === currentHomePageIndex) {
            page.classList.add('active');
        } else {
            page.classList.remove('active');
        }
    });

    // 通知动效引擎切页（PhotoEffect 监听此事件做启停）
    try {
        document.dispatchEvent(new CustomEvent('home-page-changed', { detail: { index: currentHomePageIndex } }));
    } catch (e) { /* 静默 */ }
}

// 主屏App图标点击事件
// 这些代码移到DOMContentLoaded中统一初始化

// 添加页面加载动画
window.addEventListener('load', () => {
    document.querySelector('.phone-frame').style.animation = 'phoneAppear 0.5s ease';
});

// 添加震动反馈（如果设备支持）
function vibrate() {
    if (window._vibrationDisabled) return;
    if ('vibrate' in navigator) {
        navigator.vibrate(10);
    }
}

// ========== 点击防护工具函数 ==========

/**
 * 防抖函数 - 延迟执行，只执行最后一次调用
 * 适用场景：搜索输入、窗口resize、滚动事件
 * @param {Function} func - 要执行的函数
 * @param {number} wait - 等待时间（毫秒），默认300ms
 * @returns {Function} 防抖后的函数
 */
function debounce(func, wait = 300) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func.apply(this, args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

/**
 * 节流函数 - 限制执行频率，固定间隔内只执行一次
 * 适用场景：按钮点击、滚动监听、频繁触发的事件
 * @param {Function} func - 要执行的函数
 * @param {number} limit - 最小间隔时间（毫秒），默认300ms
 * @returns {Function} 节流后的函数
 */
function throttle(func, limit = 300) {
    let inThrottle = false;
    return function executedFunction(...args) {
        if (!inThrottle) {
            func.apply(this, args);
            inThrottle = true;
            setTimeout(() => {
                inThrottle = false;
            }, limit);
        }
    };
}

/**
 * 全局操作锁存储
 * 用于防止异步操作重复执行
 */
const _operationLocks = {};

/**
 * 检查操作锁状态
 * @param {string} lockName - 锁名称
 * @returns {boolean} 是否已锁定
 */
function isLocked(lockName) {
    return _operationLocks[lockName] === true;
}

/**
 * 设置操作锁
 * @param {string} lockName - 锁名称
 * @param {boolean} locked - 锁定状态
 */
function setLock(lockName, locked) {
    _operationLocks[lockName] = locked;
}

/**
 * 带锁的异步操作包装器
 * 防止异步操作在执行期间被重复触发
 * 适用场景：API调用、数据导出、AI回复等耗时操作
 * @param {string} lockName - 锁名称（建议使用 'ManagerName_methodName' 格式）
 * @param {Function} asyncFunc - 异步函数
 * @returns {Promise} 操作结果，如果被锁定则返回 null
 * 
 * 使用示例：
 * async sendMessage() {
 *     const result = await withLock('ChatManager_sendMessage', async () => {
 *         // 实际发送逻辑
 *         return await this.doSend();
 *     });
 *     if (result === null) {
 *         console.log('操作被锁定，跳过');
 *     }
 * }
 */
async function withLock(lockName, asyncFunc) {
    if (isLocked(lockName)) {
        console.log(`[withLock] ${lockName} 已锁定，跳过本次调用`);
        return null;
    }
    
    setLock(lockName, true);
    try {
        return await asyncFunc();
    } finally {
        setLock(lockName, false);
    }
}

/**
 * 创建一次性点击处理器
 * 执行后自动禁用元素，防止重复点击
 * 适用场景：表单提交、确认按钮、不可逆操作
 * @param {HTMLElement} element - 要禁用的元素
 * @param {Function} handler - 点击处理函数
 * @param {number} cooldown - 冷却时间（毫秒），0表示永久禁用，默认1000ms
 */
function onceClick(element, handler, cooldown = 1000) {
    if (!element) return;
    
    element.addEventListener('click', async function(e) {
        if (this.disabled || this.dataset.clicking === 'true') {
            return;
        }
        
        this.dataset.clicking = 'true';
        this.disabled = true;
        
        try {
            await handler.call(this, e);
        } finally {
            if (cooldown > 0) {
                setTimeout(() => {
                    this.disabled = false;
                    this.dataset.clicking = '';
                }, cooldown);
            }
        }
    });
}

// ========== 点击防护工具函数 END ==========

// 将图片文件压缩并生成 dataURL（缩略图）
function compressImageFile(file, maxWidth = 1024, quality = 0.75) {
    return new Promise((resolve, reject) => {
        if (!file) return reject(new Error('no file'));
        if (!file.type || !file.type.startsWith('image/')) return reject(new Error('not image'));

        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read error'));
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                let w = img.width;
                let h = img.height;
                if (w > maxWidth) {
                    h = Math.round(h * (maxWidth / w));
                    w = maxWidth;
                }
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                try {
                    const mime = (file.type === 'image/png' || file.type === 'image/webp') ? file.type : 'image/jpeg';
                    const dataUrl = canvas.toDataURL(mime, quality);
                    resolve(dataUrl);
                } catch (err) {
                    // 如果 canvas 转换失败，回退为原始 base64
                    resolve(e.target.result);
                }
            };
            img.onerror = () => {
                // 无法解析为图片，回退原始 base64
                resolve(e.target.result);
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}



// 电池电量模拟更新（可选）
function updateBattery() {
    if ('getBattery' in navigator) {
        navigator.getBattery().then(battery => {
            const batteryLevel = Math.round(battery.level * 100);
            const batteryElement = document.querySelector('.battery');
            if (batteryElement) {
                batteryElement.textContent = `🔋 ${batteryLevel}%`;
            }
            
            battery.addEventListener('levelchange', () => {
                const newLevel = Math.round(battery.level * 100);
                const el = document.querySelector('.battery');
                if (el) {
                    el.textContent = `🔋 ${newLevel}%`;
                }
            });
        });
    }
}

updateBattery();

// ========== App图标定制功能 ==========
const DEFAULT_APP_NAMES = {
    weather: '天气', calendar: '日历', wechat: '微信',
    worldbook: '世界书', findphone: '查手机', meet: '遇见',
    memory: '记忆', monitor: '监控', dreamland: '眠梦',
    homegarden: '云栖', work: '打工', endlesssummer: '无尽夏',
    settings: '设置', font: '字体', theme: '主题',
    qingshi: '情事了了', trace: '踪迹', cartridge: '宴卡',
    shop: '商城'
};

let currentEditingApp = '';

// 获取弹窗元素
const iconModal = document.getElementById('icon-modal');
const urlModal = document.getElementById('url-modal');
const hiddenFileInput = document.getElementById('hidden-file-input');

// ---- 更换图标按钮点击 → 直接打开图标来源选择弹窗 ----
document.querySelectorAll('.change-icon-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
        e.stopPropagation();
        currentEditingApp = this.getAttribute('data-app');
        showIconModal();
        vibrate();
    });
});

// ---- 重置按钮点击 ----
document.querySelectorAll('.reset-app-btn').forEach(btn => {
    btn.addEventListener('click', function(e) {
        e.stopPropagation();
        const appName = this.getAttribute('data-app');
        if (confirm(`确定恢复「${DEFAULT_APP_NAMES[appName] || appName}」为默认图标？`)) {
            resetAppIcon(appName);
            vibrate();
        }
    });
});

// ---- 显示图标来源选择弹窗 ----
function showIconModal() {
    iconModal.classList.add('show');
    const modalContent = iconModal.querySelector('.modal-content');
    if (modalContent) {
        modalContent.style.opacity = '1';
        modalContent.style.transform = 'translateY(0)';
    }
}

function hideIconModal() {
    iconModal.classList.remove('show');
}

// ---- URL弹窗 ----
function showUrlModal() {
    urlModal.classList.add('show');
    const modalContent = urlModal.querySelector('.modal-content');
    if (modalContent) {
        modalContent.style.opacity = '1';
        modalContent.style.transform = 'translateY(0)';
    }
}

function hideUrlModal() {
    urlModal.classList.remove('show');
    document.getElementById('url-input').value = '';
}

// 选择本地图片（旧入口）
document.getElementById('select-local').addEventListener('click', function() {
    hideIconModal();
    hiddenFileInput.click();
    vibrate();
});

// 选择网络URL（旧入口）
document.getElementById('select-url').addEventListener('click', function() {
    hideIconModal();
    showUrlModal();
    vibrate();
});

// 关闭按钮 - 图标弹窗与URL弹窗
document.querySelectorAll('#icon-modal .modal-close, #url-modal .modal-close').forEach(btn => {
    btn.addEventListener('click', function() {
        hideIconModal();
        hideUrlModal();
        vibrate();
    });
});

// URL弹窗取消按钮 - 精确选择#url-modal内的取消按钮
const urlCancelBtn = document.querySelector('#url-modal .modal-cancel-btn');
if (urlCancelBtn) {
    urlCancelBtn.addEventListener('click', function() {
        hideUrlModal();
        vibrate();
    });
}

// URL确定按钮
document.getElementById('confirm-url').addEventListener('click', function() {
    const url = document.getElementById('url-input').value.trim();
    if (url && currentEditingApp) {
        saveAppIcon(currentEditingApp, url);
        hideUrlModal();
        vibrate();
    }
});

// URL输入框回车
document.getElementById('url-input').addEventListener('keypress', function(e) {
    if (e.key === 'Enter') {
        document.getElementById('confirm-url').click();
    }
});

// 本地文件选择
hiddenFileInput.addEventListener('change', function(e) {
    const file = e.target.files[0];
    if (file && file.type.startsWith('image/') && currentEditingApp) {
        const appName = currentEditingApp;
        compressImageFile(file, 600, 0.8).then(dataUrl => {
            saveAppIcon(appName, dataUrl);
        }).catch(() => {
            const reader = new FileReader();
            reader.onload = function(event) {
                saveAppIcon(appName, event.target.result);
            };
            reader.readAsDataURL(file);
        });
    }
    this.value = '';
});

// ---- 保存App图标 ----
async function saveAppIcon(appName, iconData) {
    // 应用到DOM
    applyAppIcon(appName, iconData);
    
    // 持久化
    try {
        const record = await AppDB.appSettings.get('custom_app_config');
        const allConfig = record?.value || {};
        allConfig[appName] = { icon: iconData };
        await AppDB.appSettings.put({ key: 'custom_app_config', value: allConfig });
        console.log(`✅ App图标已保存: ${appName}`);
    } catch (error) {
        console.error('❌ 保存App图标失败:', error);
    }
    
    updateResetBtnVisibility(appName, true);
}

// ---- 应用App图标到DOM（3处位置） ----
function applyAppIcon(appName, iconData) {
    if (!iconData) return;
    // 卡片图标
    const cardIconBox = document.querySelector(`.app-card[data-app="${appName}"] .app-card-icon-box`);
    if (cardIconBox) updateIconElement(cardIconBox, iconData);
    // 主屏图标
    const mainIconBox = document.querySelector(`.app-icon[data-app="${appName}"] .icon-box`);
    if (mainIconBox) updateIconElement(mainIconBox, iconData);
    // 底部导航图标
    const navIcon = document.querySelector(`.home-nav-item[data-page="${appName}"] .nav-icon`);
    if (navIcon) updateIconElement(navIcon, iconData);
}

// ---- 重置App图标 ----
async function resetAppIcon(appName) {
    // 重置卡片图标
    const cardIconBox = document.querySelector(`.app-card[data-app="${appName}"] .app-card-icon-box`);
    if (cardIconBox) resetIconElement(cardIconBox, appName);
    // 重置主屏图标
    const mainIconBox = document.querySelector(`.app-icon[data-app="${appName}"] .icon-box`);
    if (mainIconBox) resetIconElement(mainIconBox, appName);
    // 重置底部导航图标
    const navIcon = document.querySelector(`.home-nav-item[data-page="${appName}"] .nav-icon`);
    if (navIcon) resetIconElement(navIcon, appName);
    
    // 从数据库删除该App配置
    try {
        const record = await AppDB.appSettings.get('custom_app_config');
        const allConfig = record?.value || {};
        delete allConfig[appName];
        await AppDB.appSettings.put({ key: 'custom_app_config', value: allConfig });
        console.log(`✅ 已重置图标: ${appName}`);
    } catch (error) {
        console.error('❌ 重置失败:', error);
    }
    
    updateResetBtnVisibility(appName, false);
}

// ---- 重置图标元素（重建原始icon-line子元素） ----
function resetIconElement(element, appName) {
    element.style.backgroundImage = '';
    element.style.backgroundSize = '';
    element.style.backgroundPosition = '';
    element.style.backgroundColor = '';
    element.classList.remove('is-image');
    element.innerHTML = '';
    const iconLine = document.createElement('span');
    iconLine.className = `icon-line icon-${appName}`;
    element.appendChild(iconLine);
}

// ---- 更新图标元素 ----
function updateIconElement(element, iconData) {
    element.innerHTML = '';
    element.style.backgroundImage = `url("${iconData}")`;
    element.style.backgroundColor = 'transparent';
    element.classList.add('is-image');
}

// ---- 更新重置按钮可见性 ----
function updateResetBtnVisibility(appName, hasCustom) {
    const resetBtn = document.querySelector(`.reset-app-btn[data-app="${appName}"]`);
    if (resetBtn) {
        resetBtn.style.display = hasCustom ? '' : 'none';
    }
}

// ========== 农历转换系统 ==========
const LunarCalendar = {
    // 农历数据：1900-2100年
    // 每个数字代表一年的农历信息，包含闰月和每月天数
    lunarInfo: [
        0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
        0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
        0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
        0x06566,0x0d4a0,0x0ea50,0x06e95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
        0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
        0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
        0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
        0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b6a0,0x195a6,
        0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
        0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
        0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
        0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
        0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
        0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
        0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
        0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
        0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
        0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
        0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
        0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,
        0x0d520,0x0dd45
    ],
    
    // 天干地支
    Gan: ["甲","乙","丙","丁","戊","己","庚","辛","壬","癸"],
    Zhi: ["子","丑","寅","卯","辰","巳","午","未","申","酉","戌","亥"],
    
    // 农历月份名称
    monthNames: ["正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","冬月","腊月"],
    
    // 农历日期名称
    dayNames: [
        "初一","初二","初三","初四","初五","初六","初七","初八","初九","初十",
        "十一","十二","十三","十四","十五","十六","十七","十八","十九","二十",
        "廿一","廿二","廿三","廿四","廿五","廿六","廿七","廿八","廿九","三十"
    ],
    
    // 获取农历年份信息
    lunarYearInfo(year) {
        return this.lunarInfo[year - 1900];
    },
    
    // 获取闰月（0表示无闰月）
    leapMonth(year) {
        return this.lunarYearInfo(year) & 0xf;
    },
    
    // 获取闰月天数
    leapDays(year) {
        if (this.leapMonth(year)) {
            return (this.lunarYearInfo(year) & 0x10000) ? 30 : 29;
        }
        return 0;
    },
    
    // 获取某年某月天数
    monthDays(year, month) {
        return (this.lunarYearInfo(year) & (0x10000 >> month)) ? 30 : 29;
    },
    
    // 获取某年总天数
    lunarYearDays(year) {
        let sum = 348;
        for (let i = 0x8000; i > 0x8; i >>= 1) {
            sum += (this.lunarYearInfo(year) & i) ? 1 : 0;
        }
        return sum + this.leapDays(year);
    },
    
    // 公历转农历
    solar2lunar(date) {
        const baseDate = new Date(1900, 0, 31);
        let offset = Math.floor((date - baseDate) / 86400000);
        
        let year = 1900;
        let daysInYear = 0;
        
        // 确定农历年份
        while (year < 2100 && offset > 0) {
            daysInYear = this.lunarYearDays(year);
            offset -= daysInYear;
            year++;
        }
        if (offset < 0) {
            offset += daysInYear;
            year--;
        }
        
        // 确定农历月份
        let isLeap = false;
        let month = 1;
        const leap = this.leapMonth(year);
        
        for (month = 1; month < 13 && offset > 0; month++) {
            // 闰月
            if (leap > 0 && month === (leap + 1) && !isLeap) {
                --month;
                isLeap = true;
                daysInYear = this.leapDays(year);
            } else {
                daysInYear = this.monthDays(year, month);
            }
            
            offset -= daysInYear;
            
            if (isLeap && month === (leap + 1)) {
                isLeap = false;
            }
        }
        
        if (offset === 0 && leap > 0 && month === leap + 1) {
            if (isLeap) {
                isLeap = false;
            } else {
                isLeap = true;
                --month;
            }
        }
        
        if (offset < 0) {
            offset += daysInYear;
            --month;
        }
        
        const day = offset + 1;
        
        return {
            year: year,
            month: month,
            day: day,
            isLeap: isLeap,
            monthName: (isLeap ? "闰" : "") + this.monthNames[month - 1],
            dayName: this.dayNames[day - 1],
            ganzhiYear: this.Gan[(year - 4) % 10] + this.Zhi[(year - 4) % 12] + "年"
        };
    }
};

// ========== 日历功能 ==========
let currentCalendarYear = VirtualCalendar.getCurrentDate().getFullYear();
let currentCalendarMonth = VirtualCalendar.getCurrentDate().getMonth();

function updateCalendarHeader() {
    const yearInput = document.getElementById('calendar-year-input');
    const monthInput = document.getElementById('calendar-month-input');
    if (yearInput) {
        yearInput.value = currentCalendarYear;
    }
    if (monthInput) {
        monthInput.value = currentCalendarMonth + 1;
    }
}

function updateTodayDisplay() {
    const todayDateEl = document.querySelector('.today-date');
    const todayWeekdayEl = document.querySelector('.today-weekday');
    const todayLunarEl = document.querySelector('.today-lunar');
    
    const _rawNow = VirtualCalendar.getCurrentDate();
    const now = (window.CalendarCountryManager && CalendarCountryManager.getTimezone())
        ? CalendarCountryManager.getCountryDate()
        : _rawNow;
    const lunar = LunarCalendar.solar2lunar(now);
    
    if (todayDateEl) {
        todayDateEl.textContent = now.getDate();
    }
    if (todayWeekdayEl) {
        const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
        todayWeekdayEl.textContent = weekdays[now.getDay()];
    }
    if (todayLunarEl) {
        todayLunarEl.textContent = `${lunar.monthName}${lunar.dayName}`;
    }
}

function generateCalendar() {
    const grid = document.getElementById('calendar-grid');
    if (!grid) return;
    
    const _rawNow = VirtualCalendar.getCurrentDate();
    const now = (window.CalendarCountryManager && CalendarCountryManager.getTimezone())
        ? CalendarCountryManager.getCountryDate()
        : _rawNow;
    const isCurrentMonth = (currentCalendarYear === now.getFullYear() && currentCalendarMonth === now.getMonth());
    const today = now.getDate();
    
    // 清空网格
    grid.innerHTML = '';
    
    // 获取本月第一天是星期几
    const firstDay = new Date(currentCalendarYear, currentCalendarMonth, 1).getDay();
    
    // 获取本月天数
    const daysInMonth = new Date(currentCalendarYear, currentCalendarMonth + 1, 0).getDate();
    
    // 获取上月天数（用于显示上月日期）
    const prevMonthDays = new Date(currentCalendarYear, currentCalendarMonth, 0).getDate();
    
    // 填充上月日期
    for (let i = firstDay - 1; i >= 0; i--) {
        const dayElement = document.createElement('div');
        dayElement.className = 'calendar-day other-month';
        dayElement.textContent = prevMonthDays - i;
        grid.appendChild(dayElement);
    }
    
    // 填充本月日期
    for (let day = 1; day <= daysInMonth; day++) {
        const dayElement = document.createElement('div');
        dayElement.className = 'calendar-day';
        
        const dateNum = document.createElement('div');
        dateNum.textContent = day;
        dayElement.appendChild(dateNum);
        
        // 添加农历信息
        const currentDate = new Date(currentCalendarYear, currentCalendarMonth, day);
        const lunar = LunarCalendar.solar2lunar(currentDate);
        
        const lunarInfo = document.createElement('div');
        lunarInfo.style.fontSize = '10px';
        lunarInfo.style.color = '#999';
        lunarInfo.style.marginTop = '2px';
        
        // 【节日优先】有节日时替换农历文字显示（红色），无节日时正常显示农历
        const _countryCode = (window.CalendarCountryManager) ? CalendarCountryManager.getCountry() : 'CN';
        const _holidayName = getHolidayForDate(currentCalendarYear, currentCalendarMonth, day, _countryCode);
        if (_holidayName) {
            lunarInfo.textContent = _holidayName;
            lunarInfo.style.color = '#e74c3c';
            lunarInfo.style.fontSize = '9px';
        } else if (lunar.day === 1) {
            lunarInfo.textContent = lunar.monthName;
        } else {
            lunarInfo.textContent = lunar.dayName;
        }
        
        dayElement.appendChild(lunarInfo);
        
        // 标记今天
        if (isCurrentMonth && day === today) {
            dayElement.classList.add('today');
            lunarInfo.style.color = 'white';
        }
        
        // 添加点击事件 - 设定虚拟日历
        dayElement.addEventListener('click', function() {
            vibrate();
            showCalendarConfirmModal(currentCalendarYear, currentCalendarMonth, day);
        });
        
        grid.appendChild(dayElement);
    }
    
    // 填充下月日期（填满剩余格子）
    const totalCells = grid.children.length;
    const remainingCells = (totalCells % 7 === 0) ? 0 : 7 - (totalCells % 7);
    for (let day = 1; day <= remainingCells; day++) {
        const dayElement = document.createElement('div');
        dayElement.className = 'calendar-day other-month';
        dayElement.textContent = day;
        grid.appendChild(dayElement);
    }
    
    updateCalendarHeader();
}

// 切换到上个月
function goToPrevMonth() {
    currentCalendarMonth--;
    if (currentCalendarMonth < 0) {
        currentCalendarMonth = 11;
        currentCalendarYear--;
    }
    generateCalendar();
}

// 切换到下个月
function goToNextMonth() {
    currentCalendarMonth++;
    if (currentCalendarMonth > 11) {
        currentCalendarMonth = 0;
        currentCalendarYear++;
    }
    generateCalendar();
}

// 初始化日历
updateTodayDisplay();
generateCalendar();

// 日历月份切换
const prevMonthBtn = document.getElementById('prev-month');
const nextMonthBtn = document.getElementById('next-month');

if (prevMonthBtn) {
    prevMonthBtn.addEventListener('click', function() {
        vibrate();
        goToPrevMonth();
    });
}

if (nextMonthBtn) {
    nextMonthBtn.addEventListener('click', function() {
        vibrate();
        goToNextMonth();
    });
}

// 日历年月输入框变化监听
const yearInput = document.getElementById('calendar-year-input');
const monthInput = document.getElementById('calendar-month-input');

if (yearInput) {
    yearInput.addEventListener('change', function() {
        let year = parseInt(this.value);
        if (year < 1900) year = 1900;
        if (year > 2100) year = 2100;
        this.value = year;
        currentCalendarYear = year;
        generateCalendar();
        vibrate();
    });
}

if (monthInput) {
    monthInput.addEventListener('change', function() {
        let month = parseInt(this.value);
        if (month < 1) month = 1;
        if (month > 12) month = 12;
        this.value = month;
        currentCalendarMonth = month - 1;
        generateCalendar();
        vibrate();
    });
}

// 虚拟日历确认对话框
let pendingVirtualDate = null;

function showCalendarConfirmModal(year, month, day) {
    const modal = document.getElementById('calendar-confirm-modal');
    const confirmText = document.getElementById('calendar-confirm-text');
    const hourInput = document.getElementById('virtual-hour');
    const minuteInput = document.getElementById('virtual-minute');
    
    if (!modal || !confirmText) return;
    
    pendingVirtualDate = new Date(year, month, day);
    const lunar = LunarCalendar.solar2lunar(pendingVirtualDate);
    
    // 初始化时间输入框为当前时间
    const now = new Date();
    if (hourInput) hourInput.value = now.getHours();
    if (minuteInput) minuteInput.value = now.getMinutes();
    
    confirmText.textContent = `是否将日历设定为：${year}年${month + 1}月${day}日（${lunar.monthName}${lunar.dayName}）？\n\n设定后整个手机的日期和时间将同步更新。`;
    confirmText.style.whiteSpace = 'pre-line';
    
    modal.classList.add('active');
}

function hideCalendarConfirmModal() {
    const modal = document.getElementById('calendar-confirm-modal');
    if (modal) {
        modal.classList.remove('active');
    }
    pendingVirtualDate = null;
}

const confirmCancelBtn = document.getElementById('calendar-confirm-cancel');
const confirmConfirmBtn = document.getElementById('calendar-confirm-confirm');

if (confirmCancelBtn) {
    confirmCancelBtn.addEventListener('click', function() {
        vibrate();
        hideCalendarConfirmModal();
    });
}

if (confirmConfirmBtn) {
    confirmConfirmBtn.addEventListener('click', async function() {
        vibrate();
        
        if (pendingVirtualDate) {
            // 读取时间输入框的值
            const hourInput = document.getElementById('virtual-hour');
            const minuteInput = document.getElementById('virtual-minute');
            const hour = hourInput ? parseInt(hourInput.value) || 0 : 0;
            const minute = minuteInput ? parseInt(minuteInput.value) || 0 : 0;
            
            // 创建包含时间的完整日期对象
            let fullDate = new Date(
                pendingVirtualDate.getFullYear(),
                pendingVirtualDate.getMonth(),
                pendingVirtualDate.getDate(),
                hour,
                minute,
                0,
                0
            );
            
            // 【国家日历时区适配】如果选了外国日历，用户设定的是该国时区时间，需反向转换
            if (window.CalendarCountryManager && CalendarCountryManager.getTimezone()) {
                fullDate = CalendarCountryManager.reverseConvert(fullDate);
            }
            
            await VirtualCalendar.setVirtualDate(fullDate);
            
            // 更新所有日期显示
            updateTime();
            updateTodayDisplay();
            
            // 跳转到设定的月份
            currentCalendarYear = pendingVirtualDate.getFullYear();
            currentCalendarMonth = pendingVirtualDate.getMonth();
            generateCalendar();
            
            // 显示/隐藏重置按钮和虚拟时间提示
            const _resetBtn = document.getElementById('calendar-reset-btn');
            const _banner = document.getElementById('calendar-virtual-banner');
            if (_resetBtn) _resetBtn.style.display = '';
            if (_banner) {
                _banner.style.display = '';
                const _bannerText = document.getElementById('virtual-banner-text');
                if (_bannerText) _bannerText.textContent = `⚡ 虚拟时间：${pendingVirtualDate.getFullYear()}年${pendingVirtualDate.getMonth()+1}月${pendingVirtualDate.getDate()}日 ${String(hour).padStart(2,'0')}:${String(minute).padStart(2,'0')}`;
            }
            
            hideCalendarConfirmModal();
            
            // 显示提示
            if (typeof showToast === 'function') {
                showToast('虚拟日历已设定！日期和时间已同步更新');
            } else {
                alert('虚拟日历已设定！日期和时间已同步更新。');
            }
        }
    });
}

// 点击模态框背景关闭
const calendarModal = document.getElementById('calendar-confirm-modal');
if (calendarModal) {
    calendarModal.addEventListener('click', function(e) {
        if (e.target === this) {
            vibrate();
            hideCalendarConfirmModal();
        }
    });
}

// ===== 日历重置按钮 =====
const calendarResetBtn = document.getElementById('calendar-reset-btn');
if (calendarResetBtn) {
    calendarResetBtn.addEventListener('click', async function() {
        vibrate();
        if (confirm('确认恢复为真实日期？')) {
            await VirtualCalendar.reset();
            updateTime();
            updateTodayDisplay();
            const realNow = (window.CalendarCountryManager && CalendarCountryManager.getTimezone())
                ? CalendarCountryManager.getCountryDate()
                : new Date();
            currentCalendarYear = realNow.getFullYear();
            currentCalendarMonth = realNow.getMonth();
            generateCalendar();
            calendarResetBtn.style.display = 'none';
            const _banner = document.getElementById('calendar-virtual-banner');
            if (_banner) _banner.style.display = 'none';
            if (typeof showToast === 'function') showToast('已恢复真实日期');
        }
    });
}
// 初始化时检查是否已有虚拟日历 → 显示重置按钮
if (VirtualCalendar._cachedConfig && VirtualCalendar._cachedConfig.enabled) {
    if (calendarResetBtn) calendarResetBtn.style.display = '';
    const _banner = document.getElementById('calendar-virtual-banner');
    if (_banner) _banner.style.display = '';
}

// ===== 国家日历选择器 =====
const calendarCountrySelector = document.getElementById('calendar-country-selector');
if (calendarCountrySelector) {
    calendarCountrySelector.addEventListener('click', function() {
        vibrate();
        showCalendarCountryModal();
    });
}

function showCalendarCountryModal() {
    // 如果已存在则移除
    let existing = document.getElementById('calendar-country-modal');
    if (existing) existing.remove();
    
    const modal = document.createElement('div');
    modal.className = 'calendar-country-modal active';
    modal.id = 'calendar-country-modal';
    
    const list = document.createElement('div');
    list.className = 'calendar-country-list';
    
    const title = document.createElement('div');
    title.className = 'calendar-country-list-title';
    title.textContent = '选择日历';
    list.appendChild(title);
    
    const currentCode = (window.CalendarCountryManager) ? CalendarCountryManager.getCountry() : 'CN';
    
    for (const [code, country] of Object.entries(CALENDAR_COUNTRIES)) {
        const item = document.createElement('div');
        item.className = 'calendar-country-item' + (code === currentCode ? ' selected' : '');
        item.innerHTML = `<span>${country.flag}</span><span>${country.name}</span>${code === currentCode ? '<span class="country-check">✓</span>' : ''}`;
        item.addEventListener('click', async () => {
            vibrate();
            await CalendarCountryManager.setCountry(code);
            modal.remove();
        });
        list.appendChild(item);
    }
    
    modal.appendChild(list);
    
    // 点击背景关闭
    modal.addEventListener('click', function(e) {
        if (e.target === modal) {
            vibrate();
            modal.remove();
        }
    });
    
    document.querySelector('.phone-frame')?.appendChild(modal) || document.body.appendChild(modal);
}

// 小部件自定义功能
let widgetCustomizeTarget = ''; // 'widget' ?'avatar' ?'note-avatar'

const widgetCustomizeModal = document.getElementById('widget-customize-modal');
const widgetUrlModal = document.getElementById('widget-url-modal');
const widgetFileInput = document.getElementById('widget-file-input');
const homeWidget = document.getElementById('home-widget');
const widgetAvatar = document.getElementById('widget-avatar');
const noteAvatar = document.getElementById('note-avatar');
const postAvatar = document.getElementById('post-avatar');

// 1. 小部件背景图片点击
if (homeWidget) {
    homeWidget.addEventListener('click', function(e) {
        // 调试日志已移除
        widgetCustomizeTarget = 'widget';
        showWidgetCustomizeModal();
        vibrate();
    });
        // 调试日志已移除
} else {
    console.error('Home widget 未找?');
}

// 2. Widget头像点击
if (widgetAvatar) {
    widgetAvatar.addEventListener('click', function(e) {
        // 调试日志已移除
        e.stopPropagation();
        widgetCustomizeTarget = 'avatar';
        showWidgetCustomizeModal();
        vibrate();
    });
        // 调试日志已移除
} else {
    console.error('Widget avatar 未找?');
}

// 3. 便签头像点击
if (noteAvatar) {
    noteAvatar.addEventListener('click', function(e) {
        // 调试日志已移除
        e.stopPropagation();
        widgetCustomizeTarget = 'note-avatar';
        showWidgetCustomizeModal();
        vibrate();
    });
        // 调试日志已移除
} else {
    console.error('Note avatar 未找?');
}

// 4. 帖子小组件头像点击
if (postAvatar) {
    postAvatar.addEventListener('click', function(e) {
        e.stopPropagation();
        widgetCustomizeTarget = 'post-avatar';
        showWidgetCustomizeModal();
        vibrate();
    });
}

// 显示小部件自定义弹窗
function showWidgetCustomizeModal() {
        // 调试日志已移除
        // 调试日志已移除
    if (widgetCustomizeModal) {
        // 调试日志已移除
        widgetCustomizeModal.classList.add('show');

        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = widgetCustomizeModal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        // 动效选项仅在 home-widget 背景上传时显示（avatar/note-avatar 不支持局部动效）
        const effectOpt = document.getElementById('widget-select-effect');
        if (effectOpt) {
            effectOpt.style.display = (widgetCustomizeTarget === 'widget') ? '' : 'none';
        }
        // 调试日志已移除
        // 调试日志已移除
    } else {
        console.error('widgetCustomizeModal ?null!');
    }
}

// 隐藏小部件自定义弹窗
function hideWidgetCustomizeModal() {
    if (widgetCustomizeModal) {
        widgetCustomizeModal.classList.remove('show');
    }
}

// 显示小部件URL弹窗
function showWidgetUrlModal() {
    if (widgetUrlModal) {
        widgetUrlModal.classList.add('show');
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = widgetUrlModal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
    }
}

// 隐藏小部件URL弹窗
function hideWidgetUrlModal() {
    if (widgetUrlModal) {
        widgetUrlModal.classList.remove('show');
        const urlInput = document.getElementById('widget-url-input');
        if (urlInput) urlInput.value = '';
    }
}

// 选择本地图片
const widgetSelectLocal = document.getElementById('widget-select-local');
        // 调试日志已移除
if (widgetSelectLocal) {
    widgetSelectLocal.addEventListener('click', function(e) {
        // 调试日志已移除
        // 调试日志已移除
        // 调试日志已移除
        // 调试日志已移除
        e.stopPropagation();
        e.preventDefault();
        vibrate();
        // 调试日志已移除
        if (widgetFileInput) {
        // 调试日志已移除
            widgetFileInput.click();
        // 调试日志已移除
        } else {
            console.error('widgetFileInput不存在');
        }
        hideWidgetCustomizeModal();
    });
        // 调试日志已移除
} else {
    console.error('widget-select-local元素不存在');
}

// 选择网络URL
const widgetSelectUrl = document.getElementById('widget-select-url');
if (widgetSelectUrl) {
    widgetSelectUrl.addEventListener('click', function(e) {
        // 调试日志已移除
        e.stopPropagation();
        vibrate();
        hideWidgetCustomizeModal();
        // 调试日志已移除
        showWidgetUrlModal();
    });
} else {
    console.error('widget-select-url元素不存在');
}

// 清空图片
const widgetSelectClear = document.getElementById('widget-select-clear');
if (widgetSelectClear) {
    widgetSelectClear.addEventListener('click', async function(e) {
        e.stopPropagation();
        vibrate();
        hideWidgetCustomizeModal();
        try {
            const removeVideo = (el) => {
                const v = el.querySelector(':scope > .media-video');
                if (v) v.remove();
            };
            const resetMedia = (el) => {
                removeVideo(el);
                el.style.backgroundImage = '';
                el.style.backgroundColor = '';  // 还原 CSS 默认灰底
                el.classList.remove('has-image');
            };
            if (widgetCustomizeTarget === 'widget' && homeWidget) {
                resetMedia(homeWidget);
                await AppDB.appSettings.put({ key: 'widget-bg-url', value: '' });
            } else if (widgetCustomizeTarget === 'avatar' && widgetAvatar) {
                resetMedia(widgetAvatar);
                await AppDB.appSettings.put({ key: 'widget-avatar-url', value: '' });
            } else if (widgetCustomizeTarget === 'note-avatar' && noteAvatar) {
                resetMedia(noteAvatar);
                await AppDB.appSettings.put({ key: 'note-avatar-url', value: '' });
            } else if (widgetCustomizeTarget === 'post-avatar' && postAvatar) {
                resetMedia(postAvatar);
                await AppDB.appSettings.put({ key: 'post-avatar-url', value: '' });
            }
        } catch (err) {
            console.error('[widget-clear] 清空失败:', err);
        }
    });
}

// 动效设置（仅 home-widget 背景目标启用）
const widgetSelectEffect = document.getElementById('widget-select-effect');
if (widgetSelectEffect) {
    widgetSelectEffect.addEventListener('click', function(e) {
        e.stopPropagation();
        vibrate();
        hideWidgetCustomizeModal();
        if (widgetCustomizeTarget === 'widget' && window.PhotoEffect) {
            PhotoEffect.openConfig('photo-effect-widget');
        }
    });
}

// 小部件弹窗关闭按?
const widgetModalCloses = document.querySelectorAll('.widget-customize-modal .modal-close, .widget-url-modal .modal-close');
widgetModalCloses.forEach(btn => {
    btn.addEventListener('click', function() {
        hideWidgetCustomizeModal();
        hideWidgetUrlModal();
        vibrate();
    });
});

// 小部件弹窗遮罩层关闭
const widgetOverlays = document.querySelectorAll('.widget-customize-modal .modal-overlay, .widget-url-modal .modal-overlay');
widgetOverlays.forEach(overlay => {
    overlay.addEventListener('click', function() {
        hideWidgetCustomizeModal();
        hideWidgetUrlModal();
    });
});

// 小部件URL确定按钮
const widgetConfirmUrl = document.getElementById('widget-confirm-url');
if (widgetConfirmUrl) {
    widgetConfirmUrl.addEventListener('click', async function() {
        const urlInput = document.getElementById('widget-url-input');
        const url = urlInput ? urlInput.value.trim() : '';
        if (url) {
            const kind = isVideoUrl(url) ? 'video' : 'image';
            await applyWidgetImage(url, kind);
            hideWidgetUrlModal();
            vibrate();
        }
    });
}

// 小部件URL取消按钮
const widgetCancelBtns = document.querySelectorAll('.widget-url-modal .modal-cancel-btn');
widgetCancelBtns.forEach(btn => {
    btn.addEventListener('click', function() {
        hideWidgetUrlModal();
        vibrate();
    });
});

// 小部件URL输入框回?
const widgetUrlInput = document.getElementById('widget-url-input');
if (widgetUrlInput) {
    widgetUrlInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter' && widgetConfirmUrl) {
            widgetConfirmUrl.click();
        }
    });
}

// 小部件本地文件选择
    if (widgetFileInput) {
    widgetFileInput.addEventListener('change', async function(e) {
        const file = e.target.files[0];
        if (file) {
            if (file.type.startsWith('video/')) {
                // 视频大小限制 10MB
                if (file.size > 10 * 1024 * 1024) {
                    alert('视频文件不能超过 10MB');
                    this.value = '';
                    return;
                }
                // 视频：原样存为 dataURL（短视频循环播放）
                const reader = new FileReader();
                reader.onload = async function(event) { await applyWidgetImage(event.target.result, 'video'); };
                reader.readAsDataURL(file);
            } else if (file.type.startsWith('image/')) {
                // 只对 jpeg 压缩；png/gif/webp/apng 等保留原数据以维持透明/动画
                const isJpeg = file.type === 'image/jpeg';
                if (isJpeg) {
                    compressImageFile(file, 800, 0.8).then(async dataUrl => {
                        await applyWidgetImage(dataUrl, 'image');
                    }).catch(() => {
                        const reader = new FileReader();
                        reader.onload = async function(event) { await applyWidgetImage(event.target.result, 'image'); };
                        reader.readAsDataURL(file);
                    });
                } else {
                    const reader = new FileReader();
                    reader.onload = async function(event) { await applyWidgetImage(event.target.result, 'image'); };
                    reader.readAsDataURL(file);
                }
            }
        }
        this.value = '';
    });
}

// ---- 媒体辅助函数（图片+视频统一处理） ----
// 旧值是 string（向后兼容），新值是 { kind: 'image'|'video', url }
function readMediaValue(v) {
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

function isVideoUrl(url) {
    if (!url) return false;
    const path = String(url).split('?')[0].split('#')[0].toLowerCase();
    return /\.(mp4|webm|mov|m4v|ogv|ogg)$/.test(path);
}

function applyMediaToContainer(container, kind, url) {
    if (!container) return;
    // 总是先清旧 video（切换或重设时）
    const oldVideo = container.querySelector(':scope > .media-video');
    if (oldVideo) oldVideo.remove();
    if (kind === 'video') {
        container.style.backgroundImage = '';
        const video = document.createElement('video');
        video.className = 'media-video';
        video.autoplay = true;
        video.loop = true;
        video.muted = true;
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');
        video.src = url;
        container.appendChild(video);
        // autoplay 在某些浏览器需要显式触发
        const p = video.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
        container.style.backgroundImage = 'url("' + url + '")';
    }
    // PNG/透明媒体透底：清掉容器自身的灰底，让透明区域露出父级
    container.style.backgroundColor = 'transparent';
}

// 应用小部件图片（兼容旧签名 applyWidgetImage(url),新支持 kind 参数）
async function applyWidgetImage(mediaUrl, kind) {
    const mediaKind = (kind === 'video') ? 'video' : 'image';
    const dbValue = { kind: mediaKind, url: mediaUrl };
    if (widgetCustomizeTarget === 'widget') {
        // 设置小部件背景
        if (homeWidget) {
            applyMediaToContainer(homeWidget, mediaKind, mediaUrl);
            homeWidget.classList.add('has-image');
            await AppDB.appSettings.put({ key: 'widget-bg-url', value: dbValue });
            console.log('[调试-保存] widget-bg-url 已保存, kind:', mediaKind);
        }
    } else if (widgetCustomizeTarget === 'avatar') {
        // 设置widget头像
        if (widgetAvatar) {
            applyMediaToContainer(widgetAvatar, mediaKind, mediaUrl);
            widgetAvatar.classList.add('has-image');
            await AppDB.appSettings.put({ key: 'widget-avatar-url', value: dbValue });
            console.log('[调试-保存] widget-avatar-url 已保存, kind:', mediaKind);
        }
    } else if (widgetCustomizeTarget === 'note-avatar') {
        // 设置便签头像
        if (noteAvatar) {
            applyMediaToContainer(noteAvatar, mediaKind, mediaUrl);
            noteAvatar.classList.add('has-image');
            await AppDB.appSettings.put({ key: 'note-avatar-url', value: dbValue });
            console.log('[调试-保存] note-avatar-url 已保存, kind:', mediaKind);
        }
    } else if (widgetCustomizeTarget === 'post-avatar') {
        // 设置帖子头像
        if (postAvatar) {
            applyMediaToContainer(postAvatar, mediaKind, mediaUrl);
            postAvatar.classList.add('has-image');
            await AppDB.appSettings.put({ key: 'post-avatar-url', value: dbValue });
            console.log('[调试-保存] post-avatar-url 已保存, kind:', mediaKind);
        }
    }
}

// 帖子气泡滚动检测：原始位置静止 → 滚到完全消失左边 → 立即跳回原始位置重来
function refreshBubbleScroll() {
    const bubble = document.getElementById('post-bubble');
    const inner = bubble && bubble.querySelector('.post-bubble-inner');
    if (!bubble || !inner) return;
    // 临时移除 scrolling 测量原始宽度
    bubble.classList.remove('scrolling');
    requestAnimationFrame(() => {
        const bubbleW = bubble.clientWidth;
        const innerW = inner.scrollWidth;
        const overflow = innerW > bubbleW + 1;
        if (overflow) {
            // 终点：inner 完全滚出 bubble 左边外（translateX = -innerW）
            // 速度 ~12px/秒（慢档），最小 10 秒
            const dur = Math.max(10, innerW / 12);
            bubble.style.setProperty('--bubble-scroll-dur', dur + 's');
            bubble.style.setProperty('--bubble-end', (-innerW) + 'px');
            bubble.classList.add('scrolling');
        }
    });
}

// 文本编辑功能
const editableTexts = {
    'widget-name': '你的名字',
    'widget-id': '@yourID',
    'widget-signature': '淅淅沥沥的潮湿水汽，落在指尖是雨',
    'widget-location': '上海',
    'search-widget-title': 'Amor Fati',
    'search-widget-clear': 'miss me',
    'search-widget-item': '我的岸很低……',
    'search-widget-item-2': '我就会被淹没',
    'slot-caption-3': '可我喘不過氣了',
    'post-name': 'RAINING',
    'post-time': '26-02-14 17:20 发布于 ing',
    'post-text': '乘着海潮逃向无边无际的远方',
    'post-bubble': '你一点也不感到疼痛吗？'
};

let currentEditingElement = null;
let currentEditingId = null;
let currentEditCallback = null; // 新增：存储回调函数

// 获取文本编辑模态框元素
const textEditModal = document.getElementById('text-edit-modal');
const textEditTitle = document.getElementById('text-edit-title');
const textEditInput = document.getElementById('text-edit-input');
const textEditConfirm = document.getElementById('text-edit-confirm');
const textEditCancel = document.getElementById('text-edit-cancel');
const textEditClose = document.getElementById('text-edit-close');

// 显示文本编辑模态框
function showTextEditModal(title, currentValue, callback, currentColor) {
    textEditTitle.textContent = title;
    textEditInput.value = currentValue;
    // 同步颜色输入
    const colorInput = document.getElementById('text-edit-color');
    if (colorInput) colorInput.value = (currentColor && /^#[0-9a-fA-F]{6}$/.test(currentColor)) ? currentColor : '#333333';
    textEditModal.classList.add('active');

    // 存储回调函数（如果提供）
    currentEditCallback = callback || null;
    
    // 强制设置 modal-content 的样式以修复透明度问题
    const modalContent = textEditModal.querySelector('.modal-content');
    if (modalContent) {
        modalContent.style.opacity = '1';
        modalContent.style.transform = 'translateY(0)';
    }
    
    setTimeout(() => {
        textEditInput.focus();
        textEditInput.select();
    }, 100);
}

// 隐藏文本编辑模态框
function hideTextEditModal() {
    textEditModal.classList.remove('active');
    textEditInput.value = '';
    currentEditingElement = null;
    currentEditingId = null;
    currentEditCallback = null; // 清理回调函数
}

// 为可编辑文本添加点击事件
Object.keys(editableTexts).forEach(id => {
    const element = document.getElementById(id);
    if (element) {
        element.addEventListener('click', function() {
            vibrate();
            
            let currentText;
            let modalTitle;
            
            if (id === 'widget-location') {
                currentText = element.querySelector('.location-text').textContent;
                modalTitle = '编辑定位';
            } else if (id === 'widget-name') {
                currentText = element.textContent;
                modalTitle = '编辑姓名';
            } else if (id === 'widget-id') {
                currentText = element.textContent;
                modalTitle = '编辑ID';
            } else if (id === 'widget-signature') {
                currentText = element.textContent;
                modalTitle = '编辑个性签名';
            } else if (id === 'search-widget-title') {
                currentText = element.textContent;
                modalTitle = '编辑搜索标题';
            } else if (id === 'search-widget-clear') {
                currentText = element.textContent;
                modalTitle = '编辑清空按钮文字';
            } else if (id === 'search-widget-item') {
                currentText = element.textContent;
                modalTitle = '编辑搜索记录1';
            } else if (id === 'search-widget-item-2') {
                currentText = element.textContent;
                modalTitle = '编辑搜索记录2';
            } else if (id === 'slot-caption-3') {
                currentText = element.textContent;
                modalTitle = '编辑文字';
            } else if (id === 'post-name') {
                currentText = element.textContent;
                modalTitle = '编辑昵称';
            } else if (id === 'post-time') {
                currentText = element.textContent;
                modalTitle = '编辑时间';
            } else if (id === 'post-text') {
                currentText = element.textContent;
                modalTitle = '编辑正文';
            } else if (id === 'post-bubble') {
                const inner = element.querySelector('.post-bubble-inner');
                currentText = inner ? inner.textContent : element.textContent;
                modalTitle = '编辑气泡文字';
            }
            
            // 读取该元素当前的独立颜色（如已设过）
            const sourceEl = (id === 'widget-location') ? element.querySelector('.location-text') :
                             (id === 'post-bubble') ? element.querySelector('.post-bubble-inner') :
                             element;
            const currentColor = (sourceEl && sourceEl.dataset.colorHex) ? sourceEl.dataset.colorHex : '#333333';

            currentEditingElement = element;
            currentEditingId = id;
            showTextEditModal(modalTitle, currentText, null, currentColor);
        });
    }
});

// 确认编辑
textEditConfirm.addEventListener('click', async function() {
    const newText = textEditInput.value.trim();
    
    // 优先使用回调函数模式（便签等功能）
    if (currentEditCallback) {
        await currentEditCallback(newText);
        vibrate();
    } else if (newText !== '' && currentEditingElement && currentEditingId) {
        // 原有的直接元素模式（widget-name、widget-id、widget-signature）
        if (currentEditingId === 'widget-location') {
            currentEditingElement.querySelector('.location-text').textContent = newText;
        } else if (currentEditingId === 'post-bubble') {
            const inner = currentEditingElement.querySelector('.post-bubble-inner');
            if (inner) inner.textContent = newText;
            // 文字变化后重新检测溢出
            if (typeof refreshBubbleScroll === 'function') refreshBubbleScroll();
        } else {
            currentEditingElement.textContent = newText;
        }

        // 保存到IndexedDB
        await AppDB.appSettings.put({ key: currentEditingId, value: newText });
        console.log(`[调试-保存] ${currentEditingId} 已保存:`, newText);

        // 处理独立字体颜色（覆盖全局，用 !important）
        const colorInput = document.getElementById('text-edit-color');
        const newColor = colorInput ? colorInput.value : '#333333';
        const targetEl = (currentEditingId === 'widget-location') ? currentEditingElement.querySelector('.location-text') :
                         (currentEditingId === 'post-bubble') ? currentEditingElement.querySelector('.post-bubble-inner') :
                         currentEditingElement;
        if (targetEl) {
            const isDefault = !newColor || newColor.toLowerCase() === '#333333';
            if (isDefault) {
                targetEl.style.removeProperty('color');
                delete targetEl.dataset.colorHex;
                try { await AppDB.appSettings.delete(currentEditingId + '-color'); } catch (e) {}
            } else {
                targetEl.style.setProperty('color', newColor, 'important');
                targetEl.dataset.colorHex = newColor;
                await AppDB.appSettings.put({ key: currentEditingId + '-color', value: newColor });
            }
        }
        vibrate();
    }
    
    hideTextEditModal();
});

// 取消编辑
textEditCancel.addEventListener('click', function() {
    vibrate();
    hideTextEditModal();
});

// 关闭按钮
textEditClose.addEventListener('click', function() {
    vibrate();
    hideTextEditModal();
});

// 点击遮罩层关?
textEditModal.addEventListener('click', function(e) {
    if (e.target === this || e.target.classList.contains('modal-overlay')) {
        hideTextEditModal();
    }
});

// 回车确认
textEditInput.addEventListener('keypress', function(e) {
    if (e.key === 'Enter') {
        textEditConfirm.click();
    }
});

// 字体颜色「重置」按钮：把 color input 设回 #333333（确认时会清掉独立颜色）
const textEditColorReset = document.getElementById('text-edit-color-reset');
if (textEditColorReset) {
    textEditColorReset.addEventListener('click', function() {
        const colorInput = document.getElementById('text-edit-color');
        if (colorInput) colorInput.value = '#333333';
    });
}

// 便签编辑功能（三行独立编辑）
const noteWidget = document.querySelector('.note-widget');
const noteLines = document.querySelectorAll('.note-line');
const noteTitle = document.getElementById('note-title');

if (noteWidget && noteLines.length > 0) {
    // 为每一行添加点击编辑功?
    const defaultTexts = {
        '1': 'Not yesterday I learned to know,',
        '2': 'The love of bare November days,',
        '3': 'Before the coming of the snow.'
    };
    
    noteLines.forEach(function(noteLine) {
        noteLine.addEventListener('click', function(e) {
            e.stopPropagation();
            const lineNumber = noteLine.getAttribute('data-line');
            const currentText = noteLine.textContent.trim();
            const defaultText = defaultTexts[lineNumber];
            const inputText = currentText === defaultText ? '' : currentText;
            
            showTextEditModal(`签${lineNumber}`, inputText, async function(newText) {
                if (newText.trim()) {
                    noteLine.textContent = newText;
                    await AppDB.appSettings.put({ key: `note-line-${lineNumber}`, value: newText });
                    console.log(`[调试-保存] note-line-${lineNumber}: 已保存 (值:${newText})`);
                } else {
                    noteLine.innerHTML = `<p>${defaultText}</p>`;
                    await AppDB.appSettings.delete(`note-line-${lineNumber}`);
                    console.log(`[调试-保存] note-line-${lineNumber}: 已删除(恢复默认)`);
                }
            });
        });
    });
}

// 便签标题点击编辑功能
if (noteTitle) {
    noteTitle.addEventListener('click', function(e) {
        e.stopPropagation();
        const currentTitle = noteTitle.textContent.trim();
        const defaultTitle = 'Snow';
        const inputText = currentTitle === defaultTitle ? '' : currentTitle;
        
        showTextEditModal('编辑标题', inputText, async function(newTitle) {
            if (newTitle.trim()) {
                noteTitle.textContent = newTitle;
                await AppDB.appSettings.put({ key: 'note-title', value: newTitle });
                console.log(`[调试-保存] note-title: 已保存 (值:${newTitle})`);
            } else {
                noteTitle.textContent = defaultTitle;
                await AppDB.appSettings.delete('note-title');
                console.log(`[调试-保存] note-title: 已删除(恢复默认)`);
            }
        });
    });
}

// 便签头像的点击事件已经在上面的小部件自定义功能中统一处理

// ========== API Provider 适配层 ==========
// 根据URL域名自动识别提供商。中转站/第三方走默认路径（行为与原代码100%一致）

function detectApiProvider(url) {
    if (!url) return 'openai-compatible';
    if (url.includes('api.anthropic.com')) return 'anthropic';
    if (url.includes('generativelanguage.googleapis.com')) return 'gemini';
    return 'openai-compatible';
}

function buildApiEndpoint(baseUrl, provider) {
    let url = baseUrl.replace(/\/+$/, '');
    switch (provider) {
        case 'anthropic':
            url = url.replace(/\/v\d+(\/.*)?$/, '');
            return url + '/v1/messages';
        case 'gemini':
            url = url.replace(/\/v1beta(\/.*)?$/, '');
            return url + '/v1beta/openai/chat/completions';
        default:
            if (!url.endsWith('/chat/completions')) {
                if (!/\/v\d+/.test(url)) {
                    url += '/v1';
                }
                url += '/chat/completions';
            }
            return url;
    }
}

function buildApiHeaders(apiKey, provider) {
    if (provider === 'anthropic') {
        return {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
        };
    }
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
    };
}

/**
 * APK 跨域绕过:Android WebView 环境下走 NativeApp.fetchAsync (native HTTP),
 * 避免中转站 CORS 白名单不接受 https://localhost origin 导致 failed to fetch。
 * Web 环境保持原生 fetch 不变。
 *
 * 包装为兼容 fetch Response 的最小子集 (.ok / .status / .statusText / .text / .json),
 * 不暴露 .body,callAIAPI 等流式分支自动跳过。
 */
async function callApiViaBridge(url, options) {
    options = options || {};
    if (typeof NativeApp !== 'undefined' && NativeApp.isNative && typeof NativeApp.fetchAsync === 'function') {
        const nativeResult = await NativeApp.fetchAsync(url, {
            method: options.method || 'GET',
            headers: options.headers || {},
            body: options.body || ''
        });
        return {
            ok: nativeResult.status >= 200 && nativeResult.status < 300,
            status: nativeResult.status,
            statusText: '',
            text: async () => nativeResult.body || '',
            json: async () => JSON.parse(nativeResult.body || '')
        };
    }
    return fetch(url, options);
}
window.callApiViaBridge = callApiViaBridge;

function buildApiBody(messages, model, temperature, stream, provider, maxTokens) {
    if (provider === 'anthropic') {
        let systemContent = '';
        const filtered = [];
        for (const msg of messages) {
            if (msg.role === 'system') {
                const text = typeof msg.content === 'string'
                    ? msg.content
                    : (Array.isArray(msg.content)
                        ? msg.content.filter(c => c.type === 'text').map(c => c.text).join('\n')
                        : String(msg.content));
                systemContent += (systemContent ? '\n\n' : '') + text;
            } else {
                let content = msg.content;
                if (Array.isArray(content)) {
                    content = content.map(block => {
                        if (block.type === 'image_url' && block.image_url?.url) {
                            const m = block.image_url.url.match(/^data:(image\/[^;]+);base64,(.+)$/);
                            if (m) return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
                            return { type: 'image', source: { type: 'url', url: block.image_url.url } };
                        }
                        return block;
                    });
                }
                filtered.push({ role: msg.role, content });
            }
        }
        const consolidated = [];
        for (const msg of filtered) {
            if (consolidated.length > 0 && consolidated[consolidated.length - 1].role === msg.role) {
                const prev = consolidated[consolidated.length - 1];
                const toBlocks = (c) => typeof c === 'string'
                    ? [{ type: 'text', text: c }]
                    : (Array.isArray(c) ? c : [{ type: 'text', text: String(c) }]);
                prev.content = [...toBlocks(prev.content), ...toBlocks(msg.content)];
            } else {
                consolidated.push({ role: msg.role, content: msg.content });
            }
        }
        const claudeMaxTokens = maxTokens ? Math.min(maxTokens, 16384) : 8192;
        const body = { model, messages: consolidated, max_tokens: claudeMaxTokens, temperature };
        if (systemContent) body.system = systemContent;
        if (stream) body.stream = true;
        return body;
    }
    const body = { model, messages, stream: !!stream, temperature };
    if (maxTokens) body.max_tokens = maxTokens;
    return body;
}

function parseApiResponse(data, provider) {
    if (provider === 'anthropic') {
        return data.content?.[0]?.text || '抱歉，我没有收到有效的回复';
    }
    return data.choices?.[0]?.message?.content || '抱歉，我没有收到有效的回复';
}

function parseStreamChunk(line, provider) {
    const data = line.replace(/^data:\s*/, '').trim();
    if (!data || data === '[DONE]') return null;
    try {
        const json = JSON.parse(data);
        if (provider === 'anthropic') {
            return (json.type === 'content_block_delta') ? (json.delta?.text || null) : null;
        }
        return json.choices?.[0]?.delta?.content || null;
    } catch { return null; }
}

async function fetchModelList(baseUrl, apiKey, provider) {
    if (provider === 'anthropic') {
        try {
            let url = baseUrl.replace(/\/+$/, '').replace(/\/v\d+(\/.*)?$/, '');
            const resp = await callApiViaBridge(url + '/v1/models', {
                headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
                mode: 'cors'
            });
            if (resp.ok) { const d = await resp.json(); if (d.data?.length > 0) return d.data; }
        } catch (e) { console.warn('Anthropic models端点不可用，使用预置列表'); }
        return [
            { id: 'claude-sonnet-4-20250514' },
            { id: 'claude-3-7-sonnet-20250219' },
            { id: 'claude-3-5-sonnet-20241022' },
            { id: 'claude-3-5-haiku-20241022' },
            { id: 'claude-3-opus-20240229' },
            { id: 'claude-3-haiku-20240307' }
        ];
    }
    if (provider === 'gemini') {
        let url = baseUrl.replace(/\/+$/, '').replace(/\/v1beta(\/.*)?$/, '');
        const resp = await callApiViaBridge(url + '/v1beta/openai/models', {
            headers: { 'Authorization': `Bearer ${apiKey}` }, mode: 'cors'
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const d = await resp.json();
        return d.data || [];
    }
    let url = baseUrl.replace(/\/+$/, '').replace(/\/chat\/completions.*$/, '');
    if (!/\/v\d+/.test(url)) url += '/v1';
    const resp = await callApiViaBridge(url + '/models', {
        headers: { 'Authorization': `Bearer ${apiKey}` }, mode: 'cors'
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const d = await resp.json();
    return d.data || [];
}

async function adaptedAIFetch(url, apiKey, model, messages, temperature, maxTokens) {
    const provider = detectApiProvider(url);
    const endpoint = buildApiEndpoint(url, provider);
    const headers = buildApiHeaders(apiKey, provider);
    const body = buildApiBody(messages, model, temperature || 0.7, false, provider, maxTokens);
    const response = await callApiViaBridge(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!response.ok) {
        const errText = await response.text().catch(() => response.statusText);
        let errMsg = `API请求失败 (HTTP ${response.status})`;
        try { const ej = JSON.parse(errText); errMsg = `HTTP ${response.status}: ${ej.error?.message || ej.message || errText}`; } catch { errMsg = `HTTP ${response.status}: ${errText || response.statusText}`; }
        throw new Error(errMsg);
    }
    const data = await response.json();
    // 检测 HTTP 200 但 body 携带 error（部分中转站行为）
    if (data.error && !data.choices) {
        throw new Error('API 错误: ' + (data.error.message || data.error.type || JSON.stringify(data.error)));
    }
    if (provider === 'anthropic') {
        const text = data.content?.[0]?.text || '';
        return { choices: [{ message: { content: text }, text: text }], _raw: data };
    }
    return data;
}

window.detectApiProvider = detectApiProvider;
window.buildApiEndpoint = buildApiEndpoint;
window.buildApiHeaders = buildApiHeaders;
window.buildApiBody = buildApiBody;
window.parseApiResponse = parseApiResponse;
window.parseStreamChunk = parseStreamChunk;
window.fetchModelList = fetchModelList;
window.adaptedAIFetch = adaptedAIFetch;

// ========== AI聊天API调用函数 ==========
/**
 * 调用AI API进行对话
 * @param {string} userMessage - 用户输入的消?
 * @param {Array} chatHistory - 聊天历史记录 [{role: 'user'|'assistant', content: '...'}]
 * @param {Function} onChunk - 流式响应回调函数（可选）
 * @param {string} customPrompt - 自定义系统提示词（可选）
 * @param {number} customTemperature - 自定义温度值（可选，优先级高于用户设置）
 * @returns {Promise<string>} AI的回?
 */
async function callAIAPI(userMessage, chatHistory = [], onChunk = null, customPrompt = null, customTemperature = null) {
    // 获取保存的配置
    const baseUrl = (await AppDB.appSettings.get('ai-api-url'))?.value;
    const apiKey = (await AppDB.appSettings.get('ai-api-key'))?.value;
    const model = (await AppDB.appSettings.get('ai-model-name'))?.value;
    const savedTemp = (await AppDB.appSettings.get('ai-temperature'))?.value || '7';
    const temperature = customTemperature !== null ? customTemperature : (parseInt(savedTemp) / 10);
    
    // 使用自定义提示词或默认提示词（如果没有提供则不添加系统提示）
    const systemPrompt = customPrompt || '';

    // 检查配置是否完整
    if (!baseUrl || !apiKey || !model) {
        throw new Error('请先配置API信息');
    }

    // 构建消息数组
    const messages = [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        ...chatHistory.map(msg => {
            // 如果消息包含图片数据，转换为多模态格式
            if (msg.imageUrl) {
                return {
                    role: msg.role,
                    content: [
                        { type: 'text', text: msg.content || '（发送了一张图片）' },
                        { type: 'image_url', image_url: { url: msg.imageUrl } }
                    ]
                };
            }
            return msg;
        })
    ];

    // 处理当前用户消息
    if (typeof userMessage === 'object' && userMessage.imageUrl) {
        messages.push({
            role: 'user',
            content: [
                { type: 'text', text: userMessage.text || '（发送了一张图片）' },
                { type: 'image_url', image_url: { url: userMessage.imageUrl } }
            ]
        });
    } else {
        messages.push({ role: 'user', content: userMessage });
    }

    // 构建API端点（自动适配不同Provider）
    const provider = detectApiProvider(baseUrl);
    const apiUrl = buildApiEndpoint(baseUrl, provider);

    try {
        const response = await callApiViaBridge(apiUrl, {
            method: 'POST',
            headers: buildApiHeaders(apiKey, provider),
            mode: 'cors',
            body: JSON.stringify(buildApiBody(messages, model, temperature, !!onChunk, provider))
        });

        if (!response.ok) {
            const errorText = await response.text().catch(() => response.statusText);
            let errorMsg = `HTTP ${response.status}`;
            try {
                const errorJson = JSON.parse(errorText);
                errorMsg = `HTTP ${response.status}: ${errorJson.error?.message || errorJson.message || errorText}`;
            } catch {
                errorMsg = `HTTP ${response.status}: ${errorText || response.statusText}`;
            }
            throw new Error(errorMsg);
        }

        // 如果是流式响?
        if (onChunk && response.body) {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let fullResponse = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const chunk = decoder.decode(value);
                const lines = chunk.split('\n').filter(line => line.trim().startsWith('data:'));

                for (const line of lines) {
                    const content = parseStreamChunk(line, provider);
                    if (content) {
                        fullResponse += content;
                        onChunk(content, fullResponse);
                    }
                }
            }

            return fullResponse;
        } else {
            // 非流式响应
            const data = await response.json();
            // 检测 HTTP 200 但 body 携带 error（部分中转站行为）
            if (data.error && !data.choices) {
                throw new Error('API 错误: ' + (data.error.message || data.error.type || JSON.stringify(data.error)));
            }
            return parseApiResponse(data, provider);
        }

    } catch (error) {
        console.error('AI API调用失败:', error);
        // 记录错误到日志
        if (window.ApiErrorLogger) {
            ApiErrorLogger.logError('AI对话', error, {
                endpoint: apiUrl,
                model: model
            });
        }
        throw error;
    }
}

// 检查API是否已配?
async function isAPIConfigured() {
    const apiUrl = (await AppDB.appSettings.get('ai-api-url'))?.value;
    const apiKey = (await AppDB.appSettings.get('ai-api-key'))?.value;
    const modelName = (await AppDB.appSettings.get('ai-model-name'))?.value;
    return !!(apiUrl && apiKey && modelName);
}

// 暴露到全局以便其他页面使用
window.callAIAPI = callAIAPI;
window.isAPIConfigured = isAPIConfigured;

// ========== AI聊天界面功能 ==========
function initAIChatPage() {
    const messagesContainer = document.getElementById('ai-messages');
    const inputField = document.getElementById('ai-input');
    const sendBtn = document.getElementById('ai-send-btn');
    
    if (!messagesContainer || !inputField || !sendBtn) return;

    let chatHistory = [];
    let isProcessing = false;

    // 检查API配置状?
    async function checkAPIConfig() {
        if (await isAPIConfigured()) {
            inputField.disabled = false;
            sendBtn.disabled = false;
            inputField.placeholder = '输入消息...';
            
            // 移除欢迎消息
            const welcome = messagesContainer.querySelector('.ai-welcome');
            if (welcome) {
                welcome.remove();
            }
        } else {
            inputField.disabled = true;
            sendBtn.disabled = true;
            inputField.placeholder = '请先配置API';
        }
    }

    // 添加消息到界?
    function addMessage(role, content, isTyping = false) {
        const messageDiv = document.createElement('div');
        messageDiv.className = `ai-message ${role}`;

        const avatar = document.createElement('div');
        avatar.className = 'ai-message-avatar';
        avatar.textContent = role === 'user' ? '👤' : '🤖';

        const bubble = document.createElement('div');
        bubble.className = 'ai-message-bubble';
        
        if (isTyping) {
            bubble.classList.add('typing');
            bubble.innerHTML = '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>';
        } else {
            bubble.textContent = content;
        }

        messageDiv.appendChild(avatar);
        messageDiv.appendChild(bubble);
        messagesContainer.appendChild(messageDiv);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;

        return messageDiv;
    }

    // 显示错误消息
    function showError(message) {
        const errorDiv = document.createElement('div');
        errorDiv.className = 'ai-error';
        errorDiv.textContent = message;
        messagesContainer.appendChild(errorDiv);
        messagesContainer.scrollTop = messagesContainer.scrollHeight;

        setTimeout(() => {
            errorDiv.remove();
        }, 5000);
    }

    // 发送消?
    async function sendMessage() {
        if (isProcessing) return;

        const message = inputField.value.trim();
        if (!message) return;

        // 清空输入?
        inputField.value = '';
        isProcessing = true;
        sendBtn.disabled = true;

        // 添加用户消息
        addMessage('user', message);
        chatHistory.push({ role: 'user', content: message });

        // 显示打字动画
        const typingMessage = addMessage('assistant', '', true);

        try {
            // 调用AI API
            const response = await callAIAPI(message, chatHistory);
            
            // 移除打字动画
            typingMessage.remove();

            // 添加AI回复
            addMessage('assistant', response);
            chatHistory.push({ role: 'assistant', content: response });

        } catch (error) {
            typingMessage.remove();
            showError('?' + error.message);
            console.error('AI对话失败:', error);
        } finally {
            isProcessing = false;
            sendBtn.disabled = false;
        }
    }

    // 绑定事件
    sendBtn.addEventListener('click', sendMessage);
    inputField.addEventListener('keypress', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // 初始检查配?
    checkAPIConfig();
}

// ========== 微信页面导航 ==========
const wechatTabs = document.querySelectorAll('#wechat .wechat-tab');
const wechatTabContents = document.querySelectorAll('#wechat .wechat-tab-content');

// 重置微信到主页面（聊天列表）
function resetWechatToHome() {
    wechatTabs.forEach(t => t.classList.remove('active'));
    wechatTabContents.forEach(content => content.classList.remove('active'));
    
    // 激活第一个tab（聊天列表）
    const firstTab = document.querySelector('#wechat .wechat-tab[data-tab="chats"]');
    const firstContent = document.getElementById('wechat-chats');
    if (firstTab) firstTab.classList.add('active');
    if (firstContent) firstContent.classList.add('active');
    
    // 关闭所有聊天窗口
    const chatWindow = document.getElementById('chat-window');
    if (chatWindow) {
        chatWindow.style.display = 'none';
    }
    
    // 重置ChatManager的状态
    if (window.ChatManager) {
        ChatManager.currentChat = null;
        ChatManager.currentContactId = null;
        ChatManager.currentPersona = null;
    }
    
    // 清除导航历史栈中的chat-window
    if (NavigationManager && NavigationManager.history) {
        NavigationManager.history = NavigationManager.history.filter(page => page !== 'chat-window');
    }
    
    // 更新加号按钮功能
    updateWechatAddButton('chats');
    
    // 更新标题为"微信"
    updateWechatTitle('chats');
    
    // 隐藏天气和刷新按钮（只在朋友圈显示）
    const weatherBtn = document.getElementById('wechat-weather-btn');
    const refreshBtn = document.getElementById('wechat-refresh-btn');
    if (weatherBtn) weatherBtn.style.display = 'none';
    if (refreshBtn) refreshBtn.style.display = 'none';
}

// 更新微信顶栏标题
function updateWechatTitle(currentTab) {
    const headerTitle = document.querySelector('#wechat .header-title');
    if (!headerTitle) return;
    
    const titleMap = {
        'chats': '微信',
        'contacts': '通讯录',
        'moments': '朋友圈',
        'me': '我'
    };
    
    headerTitle.textContent = titleMap[currentTab] || '微信';
}
// 导出到window对象供其他地方调用
window.updateWechatTitle = updateWechatTitle;

// 更新微信加号按钮功能
function updateWechatAddButton(currentTab) {
    const wechatMenu = document.getElementById('wechat-menu');
    if (!wechatMenu) return;
    
    if (currentTab === 'moments') {
        // 朋友圈页面：显示发送朋友圈选项
        wechatMenu.innerHTML = `
            <div class="wechat-menu-item" data-action="post-moment">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="2" y="2" width="16" height="16" rx="2"></rect>
                    <line x1="10" y1="6" x2="10" y2="14"></line>
                    <line x1="6" y1="10" x2="14" y2="10"></line>
                </svg>
                <span>发朋友圈</span>
            </div>
        `;
    } else {
        // 其他页面：显示群聊和添加朋友选项
        wechatMenu.innerHTML = `
            <div class="wechat-menu-item" data-action="group-chat">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">
                    <rect x="2" y="2" width="16" height="16" rx="2"></rect>
                    <line x1="2" y1="7" x2="18" y2="7"></line>
                    <line x1="7" y1="18" x2="7" y2="7"></line>
                </svg>
                <span>发起群聊</span>
            </div>
            <div class="wechat-menu-item" data-action="add-friend">
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">
                    <path d="M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"></path>
                    <path d="M2 18v-1a6 6 0 0 1 12 0v1"></path>
                    <line x1="16" y1="11" x2="16" y2="17"></line>
                    <line x1="13" y1="14" x2="19" y2="14"></line>
                </svg>
                <span>添加朋友</span>
            </div>
        `;
    }
    
    // 重新绑定菜单项点击事件
    const menuItems = wechatMenu.querySelectorAll('.wechat-menu-item');
    menuItems.forEach(item => {
        item.addEventListener('click', function(e) {
            e.stopPropagation();
            vibrate();
            const action = this.dataset.action;
            wechatMenu.style.display = 'none';
            
            if (action === 'group-chat') {
                // 打开选择联系人页面
                if (window.GroupChatManager) {
                    GroupChatManager.openSelectContactsModal();
                }
            } else if (action === 'add-friend') {
                // 打开搜索微信号弹窗
                const searchModal = document.getElementById('search-wechat-modal');
                if (searchModal) {
                    searchModal.style.display = 'flex';
                    const searchInput = document.getElementById('search-wechat-input');
                    const searchResult = document.getElementById('search-wechat-result');
                    if (searchInput) searchInput.value = '';
                    if (searchResult) searchResult.style.display = 'none';
                }
            } else if (action === 'post-moment') {
                // 打开发朋友圈弹窗
                if (window.PostMomentManager) {
                    window.PostMomentManager.open();
                }
            }
        });
    });
}
// 导出到window对象供其他地方调用
window.updateWechatAddButton = updateWechatAddButton;

wechatTabs.forEach(tab => {
    tab.addEventListener('click', function() {
        vibrate();
        
        const targetTab = this.dataset.tab;
        
        // 保存当前tab状态
        NavigationManager.currentWechatTab = targetTab;
        
        // 切换到其他tab时清除联系人筛选
        if (targetTab !== 'moments' && window.MomentsManager) {
            window.MomentsManager.clearContactFilter();
        }
        
        // 切换激活状态
        wechatTabs.forEach(t => t.classList.remove('active'));
        this.classList.add('active');
        
        // 切换内容
        wechatTabContents.forEach(content => {
            content.classList.remove('active');
        });
        
        const targetContent = document.getElementById(`wechat-${targetTab}`);
        if (targetContent) {
            targetContent.classList.add('active');
        }
        
        // 更新加号按钮功能
        updateWechatAddButton(targetTab);
        
        // 更新顶栏标题
        updateWechatTitle(targetTab);
        
        // 控制天气和刷新按钮显示（只在朋友圈页显示）
        const weatherBtn = document.getElementById('wechat-weather-btn');
        const refreshBtn = document.getElementById('wechat-refresh-btn');
        if (weatherBtn && refreshBtn) {
            if (targetTab === 'moments') {
                weatherBtn.style.display = 'flex';
                refreshBtn.style.display = 'flex';
            } else {
                weatherBtn.style.display = 'none';
                refreshBtn.style.display = 'none';
            }
        }
    });
});

// 微信+号按钮功能菜单
const wechatAddBtn = document.getElementById('wechat-add-btn');
const wechatMenu = document.getElementById('wechat-menu');

if (wechatAddBtn && wechatMenu) {
    // 初始化菜单为聊天页面的选项
    updateWechatAddButton('chats');
    
    wechatAddBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        vibrate();
        if (wechatMenu.style.display === 'none' || wechatMenu.style.display === '') {
            wechatMenu.style.display = 'block';
        } else {
            wechatMenu.style.display = 'none';
        }
    });
    
    // 点击其他地方关闭菜单
    document.addEventListener('click', function() {
        if (wechatMenu.style.display === 'block') {
            wechatMenu.style.display = 'none';
        }
    });
}

// 微信列表点击AI助手
document.addEventListener('click', function(e) {
    const chatItem = e.target.closest('[data-chat="ai-assistant"]');
    if (chatItem) {
        navigateToPage('ai-chat');
        // 延迟初始化，确保页面已显示
        setTimeout(() => {
            if (document.getElementById('ai-messages')) {
                initAIChatPage();
            }
        }, 100);
    }
});

        // 调试日志已移除

// ===== 设置功能管理 =====
const SettingsManager = {
    isExporting: false, // 防止重复导出
    
    // 初始化
    init() {
        this.loadSettings();
        this.bindEvents();
    },
    
    // 加载设置
    async loadSettings() {
        const apiUrl = (await AppDB.appSettings.get('ai-api-url'))?.value || '';
        const apiKey = (await AppDB.appSettings.get('ai-api-key'))?.value || '';
        const modelName = (await AppDB.appSettings.get('ai-model-name'))?.value || '';
        const temperature = (await AppDB.appSettings.get('ai-temperature'))?.value || '7';
        
        const apiUrlInput = document.getElementById('api-url');
        const apiKeyInput = document.getElementById('api-key');
        const modelNameSelect = document.getElementById('model-name');
        const temperatureInput = document.getElementById('temperature');
        const temperatureValue = document.getElementById('temperature-value');
        const modelContainer = document.getElementById('model-select-container');
        
        if (apiUrlInput) apiUrlInput.value = apiUrl;
        if (apiKeyInput) apiKeyInput.value = apiKey;
        
        // 如果有保存的模型，显示模型选择框并设置值
        if (modelName && modelNameSelect) {
            modelContainer.style.display = 'block';
            const option = document.createElement('option');
            option.value = modelName;
            option.textContent = modelName;
            modelNameSelect.innerHTML = '';
            modelNameSelect.appendChild(option);
            modelNameSelect.value = modelName;
        }
        
        if (temperatureInput) {
            temperatureInput.value = temperature;
            if (temperatureValue) {
                temperatureValue.textContent = (parseInt(temperature) / 10).toFixed(1);
            }
        }
        
        // 加载 MiniMax 语音配置 + ASR 语音识别配置 + Fish Audio 配置
        if (window.VoiceManager) {
            VoiceManager.loadMinimaxSettings();
            VoiceManager.loadAsrSettings();
            VoiceManager.loadFishSettings();
        }
        
        // 加载副API配置
        this.loadSecondaryApiSettings();

        // 加载离线推送开关状态
        this.loadBackendPushState();

        // 加载后台保活开关状态
        this.loadBackgroundKeepAliveState();
    },
    
    // 绑定事件
    bindEvents() {
        // 温度滑块
        const temperatureInput = document.getElementById('temperature');
        const temperatureValue = document.getElementById('temperature-value');
        if (temperatureInput && temperatureValue) {
            temperatureInput.addEventListener('input', function() {
                temperatureValue.textContent = (parseInt(this.value) / 10).toFixed(1);
            });
        }
        
        // 保存AI配置
        const saveAiConfigBtn = document.getElementById('save-ai-config');
        if (saveAiConfigBtn) {
            saveAiConfigBtn.addEventListener('click', () => {
                this.saveAiConfig();
            });
        }
        
        // 测试API连接
        const testConnectionBtn = document.getElementById('test-connection');
        if (testConnectionBtn) {
            testConnectionBtn.addEventListener('click', () => {
                this.testConnection();
            });
        }
        
        // 导出数据
        const exportBtn = document.getElementById('export-data');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                vibrate();
                this.exportData();
            });
        }
        
        // 导入数据
        const importBtn = document.getElementById('import-data');
        const importFileInput = document.getElementById('import-file-input');
        if (importBtn && importFileInput) {
            importBtn.addEventListener('click', () => {
                importFileInput.click();
            });
            
            importFileInput.addEventListener('change', (e) => {
                // 支持多文件选择
                this.importData(e.target.files);
                e.target.value = ''; // 清空以便再次选择同一文件
            });
        }

        // 分批导出（兼容模式）
        const exportBatchBtn = document.getElementById('export-data-batch');
        if (exportBatchBtn) {
            exportBatchBtn.addEventListener('click', () => {
                vibrate();
                this.exportDataBatch();
            });
        }

        // 清除所有数据
        const clearBtn = document.getElementById('clear-all-data');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                this.clearAllData();
            });
        }
        
        // 调试数据按钮
        const debugBtn = document.getElementById('debug-data-btn');
        if (debugBtn) {
            debugBtn.addEventListener('click', async () => {
                vibrate();
                await this.showDebugData();
            });
        }
        
        // 恢复自动备份按钮
        const restoreBackupBtn = document.getElementById('restore-auto-backup-btn');
        if (restoreBackupBtn) {
            restoreBackupBtn.addEventListener('click', () => {
                vibrate();
                if (typeof AutoBackupManager !== 'undefined') {
                    AutoBackupManager.showRestoreUI();
                } else {
                    alert('自动备份功能不可用');
                }
            });
        }
        
        // 崩溃日志复制按钮
        const crashLogBtn = document.getElementById('copy-crash-log-btn');
        if (crashLogBtn) {
            crashLogBtn.addEventListener('click', () => {
                vibrate();
                if (!window.NativeApp || !NativeApp.isNative) {
                    alert('此功能仅在APK版本中可用');
                    return;
                }
                const log = NativeApp.readCrashLog();
                if (!log || log.trim() === '') {
                    alert('暂无崩溃日志');
                    return;
                }
                navigator.clipboard.writeText(log).then(() => {
                    alert('崩溃日志已复制到剪贴板，请发送给开发者');
                }).catch(() => {
                    const ta = document.createElement('textarea');
                    ta.value = log;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                    alert('崩溃日志已复制到剪贴板，请发送给开发者');
                });
            });
        }

        // 账号鉴权恢复（鉴权凭证过期后在 app 内恢复，无需重装 / 等待）
        const reauthBtn = document.getElementById('reauth-recovery-btn');
        const reauthModal = document.getElementById('reauth-recovery-modal');
        const reauthInput = document.getElementById('reauth-recovery-input');
        const reauthSubmit = document.getElementById('reauth-recovery-submit');
        const reauthClose = document.getElementById('reauth-recovery-close');
        const reauthCancel = document.getElementById('reauth-recovery-cancel');
        if (reauthBtn && reauthModal && reauthInput && reauthSubmit && reauthClose && reauthCancel) {
            const closeReauthModal = () => { reauthModal.style.display = 'none'; };
            reauthBtn.addEventListener('click', () => {
                vibrate();
                reauthInput.value = '';
                reauthModal.style.display = 'flex';
                reauthInput.focus();
            });
            reauthClose.addEventListener('click', () => { vibrate(); closeReauthModal(); });
            reauthCancel.addEventListener('click', () => { vibrate(); closeReauthModal(); });
            reauthModal.addEventListener('click', (e) => {
                if (e.target === reauthModal) closeReauthModal();
            });
            reauthSubmit.addEventListener('click', async () => {
                const cred = (reauthInput.value || '').trim();
                if (!cred) { alert('请输入鉴权密码'); return; }
                vibrate();
                const _orig = reauthSubmit.textContent;
                reauthSubmit.disabled = true;
                reauthSubmit.textContent = '鉴权中...';
                try {
                    if (window.NativeApp && NativeApp.isNative) {
                        // APK：激活码 → 换 30 天 token
                        if (!window.DeviceLock) throw new Error('设备锁模块未加载');
                        const did = await window.DeviceLock.getDeviceId();
                        await window.DeviceLock.fetchAndStoreNetlifyToken(cred, did);
                    } else {
                        // 网页：站点密码 → 换 session cookie
                        const resp = await fetch('/.netlify/functions/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ password: cred })
                        });
                        if (!resp.ok) {
                            const d = await resp.json().catch(() => ({}));
                            throw new Error(d.error || `登录失败 (${resp.status})`);
                        }
                    }
                    reauthInput.value = '';
                    closeReauthModal();
                    alert('账号鉴权恢复成功，记忆总结等功能已可正常使用');
                } catch (e) {
                    alert('鉴权恢复失败：' + (e && e.message ? e.message : e));
                } finally {
                    reauthSubmit.disabled = false;
                    reauthSubmit.textContent = _orig;
                }
            });
        }

        // 副API事件绑定
        this.bindSecondaryApiEvents();

        // 离线推送开关
        this.bindBackendPushEvents();

        // 后台保活开关
        this.bindBackgroundKeepAliveEvents();

        // WebDAV 云备份
        this.bindWebdavBackupEvents();
    },
    
    // 加载离线推送开关状态
    async loadBackendPushState() {
        const toggle = document.getElementById('backend-push-enabled');
        const statusDiv = document.getElementById('backend-push-status');
        if (!toggle || !statusDiv) return;

        try {
            if (typeof BackendSyncManager === 'undefined') {
                toggle.disabled = true;
                statusDiv.textContent = '推送服务不可用';
                statusDiv.style.color = '#999';
                return;
            }

            const enabled = await BackendSyncManager.isEnabled();
            toggle.checked = enabled;

            if (enabled) {
                const creds = await BackendSyncManager.getCredentials();
                if (creds.deviceToken) {
                    statusDiv.textContent = '已启用 · 设备已注册';
                    statusDiv.style.color = '#34c759';
                } else {
                    statusDiv.textContent = '已启用 · 等待注册...';
                    statusDiv.style.color = '#ff9500';
                }
            } else {
                statusDiv.textContent = '未启用';
                statusDiv.style.color = '#999';
            }
        } catch (e) {
            statusDiv.textContent = '状态读取失败';
            statusDiv.style.color = '#ff3b30';
        }
    },

    // 离线推送开关事件
    bindBackendPushEvents() {
        const toggle = document.getElementById('backend-push-enabled');
        const statusDiv = document.getElementById('backend-push-status');
        if (!toggle || !statusDiv) return;

        toggle.addEventListener('change', async (e) => {
            vibrate();
            const isEnabled = e.target.checked;

            // 禁用开关，防止连续点击
            toggle.disabled = true;
            statusDiv.textContent = isEnabled ? '正在注册设备...' : '正在注销...';
            statusDiv.style.color = '#007aff';

            try {
                if (typeof BackendSyncManager === 'undefined') {
                    throw new Error('推送服务不可用');
                }

                if (isEnabled) {
                    await BackendSyncManager.setEnabled(true);
                    await BackendSyncManager.register();
                    statusDiv.textContent = '已启用 · 设备已注册';
                    statusDiv.style.color = '#34c759';
                } else {
                    await BackendSyncManager.unregister();
                    await BackendSyncManager.setEnabled(false);
                    statusDiv.textContent = '未启用';
                    statusDiv.style.color = '#999';
                }
            } catch (err) {
                // 回滚开关状态
                e.target.checked = !isEnabled;
                if (typeof BackendSyncManager !== 'undefined') {
                    await BackendSyncManager.setEnabled(!isEnabled).catch(() => {});
                }
                // 友好错误提示（不暴露后端地址等技术细节）
                let errMsg = '操作失败，请稍后重试';
                const msg = err.message || '';
                if (msg.includes('推送 Token') || msg.includes('FCM') || msg.includes('JPush')) {
                    errMsg = '推送服务初始化中，请稍后重试';
                } else if (msg.includes('设备ID')) {
                    errMsg = '无法识别设备';
                } else if (msg.includes('白名单') || msg.includes('未授权')) {
                    errMsg = '此设备未获授权';
                } else if (msg.includes('不可用')) {
                    errMsg = '推送服务不可用';
                }
                statusDiv.textContent = errMsg;
                statusDiv.style.color = '#ff3b30';
            } finally {
                toggle.disabled = false;
            }
        });
    },

    // 加载后台保活开关状态
    async loadBackgroundKeepAliveState() {
        const toggle = document.getElementById('background-keepalive-enabled');
        if (!toggle) return;
        try {
            const rec = await AppDB.appSettings.get('background_keepalive_enabled');
            toggle.checked = rec?.value !== false;  // 默认开启
        } catch (_) {
            toggle.checked = true;
        }
    },

    // 后台保活开关事件
    bindBackgroundKeepAliveEvents() {
        const toggle = document.getElementById('background-keepalive-enabled');
        if (!toggle) return;
        toggle.addEventListener('change', async (e) => {
            vibrate();
            const enabled = e.target.checked;
            try {
                await AppDB.appSettings.put({ key: 'background_keepalive_enabled', value: enabled });
                if (typeof BackgroundManager !== 'undefined'
                        && typeof BackgroundManager.applyKeepAliveSetting === 'function') {
                    await BackgroundManager.applyKeepAliveSetting(enabled);
                }
            } catch (err) {
                console.warn('[后台保活] 切换失败:', err);
                toggle.checked = !enabled;  // 还原 UI
            }
        });
    },

    // WebDAV 云备份事件绑定
    bindWebdavBackupEvents() {
        const toggle = document.getElementById('webdav-backup-enabled');
        const configArea = document.getElementById('webdav-config-area');
        const providerSelect = document.getElementById('webdav-provider');
        const urlInput = document.getElementById('webdav-url');
        const usernameInput = document.getElementById('webdav-username');
        const passwordInput = document.getElementById('webdav-password');
        const intervalSelect = document.getElementById('webdav-interval');
        const keepdaysSelect = document.getElementById('webdav-keepdays');

        if (!toggle || !configArea) return;

        // 服务商预设 URL
        const providerUrls = {
            infinicloud: 'https://dm.teracloud.jp/dav/',
            jianguoyun: 'https://dav.jianguoyun.com/dav/',
            koofr: 'https://app.koofr.net/dav/Koofr/',
            custom: ''
        };

        // 加载已保存配置
        const savedConfig = this._getWebdavFormConfig();
        if (savedConfig) {
            toggle.checked = savedConfig.enabled;
            configArea.style.display = savedConfig.enabled ? 'block' : 'none';
            if (providerSelect) providerSelect.value = savedConfig.provider || 'infinicloud';
            if (urlInput) urlInput.value = savedConfig.url || '';
            if (usernameInput) usernameInput.value = savedConfig.username || '';
            if (passwordInput) passwordInput.value = savedConfig.password || '';
            if (intervalSelect) intervalSelect.value = String(savedConfig.interval || 2);
            if (keepdaysSelect) keepdaysSelect.value = String(savedConfig.keepDays || 7);
            // 自定义模式才允许编辑 URL
            if (urlInput) urlInput.readOnly = (savedConfig.provider !== 'custom');
        }

        // 开关切换：立即写入 enabled 到 localStorage + 关闭时立即 shutdown
        // 修复"关了开关但仍跑云端上传"的 bug：原来只切换 UI 展开，必须点保存才生效，
        // 导致用户切了开关但没保存 → enabled 仍 true → 定时器照跑
        toggle.addEventListener('change', () => {
            vibrate();
            configArea.style.display = toggle.checked ? 'block' : 'none';
            // 立即写入 enabled 字段（其他配置保留），让切换即时生效
            let currentConfig = {};
            try {
                currentConfig = JSON.parse(localStorage.getItem('webdav_backup_config')) || {};
            } catch (_) { /* 解析失败用空对象 */ }
            currentConfig.enabled = toggle.checked;
            localStorage.setItem('webdav_backup_config', JSON.stringify(currentConfig));
            // 关闭时立即停止定时器/监听器；开启不主动 init（避免配置未填就启动失败）
            if (typeof WebBackupManager !== 'undefined' && !toggle.checked && WebBackupManager.shutdown) {
                WebBackupManager.shutdown();
            }
        });

        // 切换服务商
        if (providerSelect) {
            providerSelect.addEventListener('change', () => {
                vibrate();
                const provider = providerSelect.value;
                if (urlInput) {
                    if (provider === 'custom') {
                        urlInput.value = '';
                        urlInput.readOnly = false;
                    } else {
                        urlInput.value = providerUrls[provider] || '';
                        urlInput.readOnly = true;
                    }
                }
            });
        }

        // 测试连接
        const testBtn = document.getElementById('webdav-test-btn');
        const testResult = document.getElementById('webdav-test-result');
        if (testBtn) {
            testBtn.addEventListener('click', async () => {
                vibrate();
                if (!urlInput.value || !usernameInput.value || !passwordInput.value) {
                    alert('请填写 WebDAV 地址、用户名和密码');
                    return;
                }
                testBtn.disabled = true;
                testBtn.textContent = '测试中...';
                if (testResult) {
                    testResult.style.display = 'block';
                    testResult.textContent = '正在连接...';
                    testResult.style.color = '#999';
                }
                try {
                    const config = {
                        url: urlInput.value,
                        username: usernameInput.value,
                        password: passwordInput.value
                    };
                    const result = await WebBackupManager.testConnection(config);
                    if (testResult) {
                        testResult.textContent = result.message;
                        testResult.style.color = result.success ? '#07c160' : '#e74c3c';
                    }
                } catch (err) {
                    if (testResult) {
                        testResult.textContent = '测试失败: ' + err.message;
                        testResult.style.color = '#e74c3c';
                    }
                } finally {
                    testBtn.disabled = false;
                    testBtn.textContent = '测试连接';
                }
            });
        }

        // 保存配置
        const saveBtn = document.getElementById('webdav-save-btn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                vibrate();
                if (toggle.checked && (!urlInput.value || !usernameInput.value || !passwordInput.value)) {
                    alert('请填写完整的 WebDAV 配置');
                    return;
                }
                const config = {
                    enabled: toggle.checked,
                    provider: providerSelect ? providerSelect.value : 'custom',
                    url: urlInput.value,
                    username: usernameInput.value,
                    password: passwordInput.value,
                    interval: parseInt(intervalSelect ? intervalSelect.value : '2'),
                    keepDays: parseInt(keepdaysSelect ? keepdaysSelect.value : '7')
                };
                localStorage.setItem('webdav_backup_config', JSON.stringify(config));
                alert('配置已保存');

                // 先 shutdown 清旧定时器/监听器（防累积），再按 enabled 决定是否 init
                // 修复：原来无条件调 init → enabled=false 时 init 提前 return 但旧 timer 不清
                if (typeof WebBackupManager !== 'undefined') {
                    if (WebBackupManager.shutdown) WebBackupManager.shutdown();
                    if (config.enabled) WebBackupManager.init();
                }
            });
        }

        // 立即备份
        const backupNowBtn = document.getElementById('webdav-backup-now-btn');
        if (backupNowBtn) {
            backupNowBtn.addEventListener('click', async () => {
                vibrate();
                if (typeof WebBackupManager === 'undefined') {
                    alert('云备份模块未加载');
                    return;
                }
                WebBackupManager._dirty = true; // 强制标记以兼容未来逻辑
                await WebBackupManager._doBackup();
            });
        }

        // 从云端恢复
        const restoreBtn = document.getElementById('webdav-restore-btn');
        if (restoreBtn) {
            restoreBtn.addEventListener('click', async () => {
                vibrate();
                if (typeof WebBackupManager === 'undefined') {
                    alert('云备份模块未加载');
                    return;
                }
                await WebBackupManager.showRestoreUI();
            });
        }
    },

    // 获取已保存的 WebDAV 配置
    _getWebdavFormConfig() {
        try {
            return JSON.parse(localStorage.getItem('webdav_backup_config'));
        } catch { return null; }
    },

    // 加载副API设置
    async loadSecondaryApiSettings() {
        if (typeof SecondaryApiManager === 'undefined') return;
        
        try {
            const config = await SecondaryApiManager.getConfig();
            
            const urlInput = document.getElementById('secondary-api-url');
            const keyInput = document.getElementById('secondary-api-key');
            const modelInput = document.getElementById('secondary-model-name');
            const tempSlider = document.getElementById('secondary-temperature');
            const tempValue = document.getElementById('secondary-temp-value');
            
            if (urlInput) urlInput.value = config.apiUrl || '';
            if (keyInput) keyInput.value = config.apiKey || '';
            if (modelInput) modelInput.value = config.modelName || '';
            if (tempSlider) {
                const tempInt = Math.round((config.temperature ?? 0.7) * 10);
                tempSlider.value = tempInt;
                if (tempValue) tempValue.textContent = (tempInt / 10).toFixed(1);
            }
        } catch (e) {
            console.error('加载副API配置失败:', e);
        }
    },
    
    // 副API事件绑定
    bindSecondaryApiEvents() {
        // 温度滑块实时显示
        const tempSlider = document.getElementById('secondary-temperature');
        const tempValue = document.getElementById('secondary-temp-value');
        if (tempSlider && tempValue) {
            tempSlider.oninput = () => {
                tempValue.textContent = (parseInt(tempSlider.value) / 10).toFixed(1);
            };
        }
        
        // 获取模型列表
        const fetchBtn = document.getElementById('secondary-fetch-models');
        if (fetchBtn) {
            fetchBtn.onclick = async () => {
                vibrate();
                const url = document.getElementById('secondary-api-url')?.value?.trim();
                const key = document.getElementById('secondary-api-key')?.value?.trim();
                if (!url || !key) {
                    alert('请先填写API地址和密钥');
                    return;
                }
                
                fetchBtn.disabled = true;
                fetchBtn.textContent = '获取中...';
                
                try {
                    let baseUrl = url.replace(/\/+$/, '');
                    // 智能判断：如果URL中已包含版本路径，不再追加/v1
                    if (!/\/v\d+/.test(baseUrl)) baseUrl += '/v1';
                    
                    const resp = await callApiViaBridge(`${baseUrl}/models`, {
                        headers: { 'Authorization': `Bearer ${key}` }
                    });
                    
                    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                    const data = await resp.json();
                    const models = (data.data || []).map(m => m.id).sort();
                    
                    if (models.length === 0) {
                        alert('未获取到模型列表');
                        return;
                    }
                    
                    const selectEl = document.getElementById('secondary-model-select');
                    if (selectEl) {
                        selectEl.innerHTML = '<option value="">请选择模型</option>' +
                            models.map(m => `<option value="${m}">${m}</option>`).join('');
                        selectEl.style.display = '';
                        selectEl.onchange = () => {
                            if (selectEl.value) {
                                const modelInput = document.getElementById('secondary-model-name');
                                if (modelInput) modelInput.value = selectEl.value;
                            }
                        };
                    }
                } catch (e) {
                    alert('获取模型失败: ' + e.message);
                } finally {
                    fetchBtn.disabled = false;
                    fetchBtn.textContent = '获取';
                }
            };
        }
        
        // 测试连接
        const testBtn = document.getElementById('secondary-test-btn');
        if (testBtn) {
            testBtn.onclick = async () => {
                vibrate();
                const statusEl = document.getElementById('secondary-api-status');
                testBtn.disabled = true;
                testBtn.textContent = '测试中...';
                
                try {
                    // 先保存当前输入再测试
                    await this.saveSecondaryApiConfig();
                    const url = document.getElementById('secondary-api-url')?.value?.trim();
                    const key = document.getElementById('secondary-api-key')?.value?.trim();
                    const models = await SecondaryApiManager.testConnection(url, key);
                    
                    if (statusEl) {
                        statusEl.textContent = `✓ 连接成功，可用模型 ${models.length} 个`;
                        statusEl.style.color = '#34c759';
                    }
                } catch (e) {
                    if (statusEl) {
                        statusEl.textContent = `✗ ${e.message}`;
                        statusEl.style.color = '#ff3b30';
                    }
                } finally {
                    testBtn.disabled = false;
                    testBtn.textContent = '测试连接';
                }
            };
        }
        
        // 保存配置
        const saveBtn = document.getElementById('secondary-save-btn');
        if (saveBtn) {
            saveBtn.onclick = async () => {
                vibrate();
                try {
                    await this.saveSecondaryApiConfig();
                    saveBtn.textContent = '✓ 已保存';
                    setTimeout(() => saveBtn.textContent = '保存配置', 1500);
                } catch (e) {
                    alert('保存失败: ' + e.message);
                }
            };
        }
    },
    
    async saveSecondaryApiConfig() {
        if (typeof SecondaryApiManager === 'undefined') return;

        const url = document.getElementById('secondary-api-url')?.value?.trim() || '';
        const key = document.getElementById('secondary-api-key')?.value?.trim() || '';
        const model = document.getElementById('secondary-model-name')?.value?.trim() || '';
        const temperature = (parseInt(document.getElementById('secondary-temperature')?.value) || 7) / 10;

        await SecondaryApiManager.saveConfig({
            apiUrl: url,
            apiKey: key,
            modelName: model,
            temperature: temperature
        });
    },

    // 保存AI配置
    async saveAiConfig() {
        const apiUrl = document.getElementById('api-url').value.trim();
        const apiKey = document.getElementById('api-key').value.trim();
        const modelName = document.getElementById('model-name').value;
        const temperature = document.getElementById('temperature').value;
        
        if (!apiUrl) {
            alert('请输入API地址');
            return;
        }
        
        if (!apiKey) {
            alert('请输入API密钥');
            return;
        }
        
        if (!modelName) {
            alert('请先测试连接并选择模型');
            return;
        }
        
        await AppDB.appSettings.put({ key: 'ai-api-url', value: apiUrl });
        await AppDB.appSettings.put({ key: 'ai-api-key', value: apiKey });
        await AppDB.appSettings.put({ key: 'ai-model-name', value: modelName });
        await AppDB.appSettings.put({ key: 'ai-temperature', value: temperature });
        
        vibrate();
        alert('AI配置已保存！');
    },
    
    // 测试API连接
    async testConnection() {
        let apiUrl = document.getElementById('api-url').value.trim();
        const apiKey = document.getElementById('api-key').value.trim();
        
        if (!apiUrl) {
            alert('请先输入API地址');
            return;
        }
        
        if (!apiKey) {
            alert('请先输入API密钥');
            return;
        }
        
        const provider = detectApiProvider(apiUrl);
        
        const btn = document.getElementById('test-connection');
        const originalText = btn.innerHTML;
        
        // 显示加载状态
        btn.classList.add('loading');
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="2" r="1.5"><animate attributeName="opacity" values="1;0;0" dur="1s" repeatCount="indefinite"/></circle><circle cx="8" cy="14" r="1.5"><animate attributeName="opacity" values="0;0;1" dur="1s" repeatCount="indefinite"/></circle></svg> 连接中...';
        vibrate();
        
        try {
            const models = await fetchModelList(apiUrl, apiKey, provider);
            
            // 连接成功后回写补全的URL
            document.getElementById('api-url').value = buildApiEndpoint(apiUrl, provider);
            
            // 填充模型下拉框
            this.populateModels(models);
            
            // 成功状态
            btn.classList.remove('loading');
            btn.classList.add('success');
            btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8l3 3 7-7"/></svg> 连接成功';
            vibrate();
            
            // 显示页面内提示
            const modelCount = models.length;
            const successTip = document.getElementById('connection-success-tip');
            const successTipText = document.getElementById('success-tip-text');
            if (successTip && successTipText) {
                successTipText.textContent = `连接成功！已获取 ${modelCount} 个可用模型，请在下方选择`;
                successTip.style.display = 'flex';
            }
            
            // 显示模型选择框
            document.getElementById('model-select-container').style.display = 'block';
            
            // 3秒后恢复按钮
            setTimeout(() => {
                btn.classList.remove('success');
                btn.innerHTML = originalText;
            }, 3000);
        } catch (error) {
            // 错误状态
            btn.classList.remove('loading');
            btn.classList.add('error');
            btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4l8 8M12 4l-8 8"/></svg> 连接失败';
            vibrate();
            
            alert(`连接失败！\n\n错误信息：${error.message}\n\n请检查：\n1. API地址是否正确（已自动补全为完整路径）\n2. API密钥是否有效\n3. 网络连接是否正常`);
            
            // 3秒后恢复按钮
            setTimeout(() => {
                btn.classList.remove('error');
                btn.innerHTML = originalText;
            }, 3000);
        }
    },
    
    // 填充模型列表
    async populateModels(models) {
        const modelSelect = document.getElementById('model-name');
        if (!modelSelect) return;
        
        // 清空现有选项
        modelSelect.innerHTML = '';
        
        if (models.length === 0) {
            modelSelect.innerHTML = '<option value="">未找到可用模型</option>';
            return;
        }
        
        // 添加模型选项
        models.forEach(model => {
            const option = document.createElement('option');
            option.value = model.id;
            option.textContent = model.id;
            modelSelect.appendChild(option);
        });
        
        // 尝试选择之前保存的模型
        const savedModelData = await AppDB.appSettings.get('ai-model-name');
        const savedModel = savedModelData?.value;
        if (savedModel && models.find(m => m.id === savedModel)) {
            modelSelect.value = savedModel;
        }
    },
    
    // 显示导出进度浮层
    showExportProgress(text, percent) {
        let overlay = document.getElementById('export-progress-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'export-progress-overlay';
            overlay.innerHTML = `
                <div class="export-progress-box">
                    <div class="export-progress-text">正在导出...</div>
                    <div class="export-progress-bar"><div class="export-progress-fill"></div></div>
                    <div class="export-progress-percent">0%</div>
                </div>
            `;
            overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;';
            const box = overlay.querySelector('.export-progress-box');
            box.style.cssText = 'background:white;padding:24px;border-radius:12px;min-width:280px;text-align:center;';
            const bar = overlay.querySelector('.export-progress-bar');
            bar.style.cssText = 'height:8px;background:#e0e0e0;border-radius:4px;margin:12px 0;overflow:hidden;';
            const fill = overlay.querySelector('.export-progress-fill');
            fill.style.cssText = 'height:100%;background:#07c160;border-radius:4px;transition:width 0.3s;width:0%;';
            document.body.appendChild(overlay);
        }
        overlay.querySelector('.export-progress-text').textContent = text;
        overlay.querySelector('.export-progress-fill').style.width = percent + '%';
        overlay.querySelector('.export-progress-percent').textContent = Math.round(percent) + '%';
        overlay.style.display = 'flex';
    },
    
    // 隐藏导出进度浮层
    hideExportProgress() {
        const overlay = document.getElementById('export-progress-overlay');
        if (overlay) {
            overlay.style.display = 'none';
        }
    },
    
    // 导出数据（流式 + 三种 sink：APK 原生 / SW 流式 / Blob 兜底）
    async exportData() {
        if (this.isExporting) {
            console.log('exportData: 正在导出中，请勿重复点击');
            return;
        }
        this.isExporting = true;

        const isAPK = typeof NativeApp !== 'undefined' && NativeApp.isNative && NativeApp.openExportFile;

        try {
            this.showExportProgress('正在收集数据...', 0);
            const lsData = BackupCore.collectLocalStorage();

            const filename = `phone-backup-${Date.now()}.json`;

            let sink, mode;
            if (isAPK) {
                sink = BackupCore.createAPKSink(filename);
                mode = 'apk';
            } else {
                const r = BackupCore.createWebSink(filename);
                sink = r.sink;
                mode = r.mode;
            }

            const progressText = mode === 'stream' ? '正在流式下载...' : '正在导出...';
            this.showExportProgress(progressText, 20);

            try {
                await BackupCore.streamWrite(sink, {
                    localStorage: lsData,
                    trigger: 'manual',
                    onProgress: (p) => this.showExportProgress(progressText, 20 + Math.round(p * 75))
                });
            } catch (streamErr) {
                // SW 流式失败 → 自动回退（gz 压缩优先，pako 不可用再 Blob 明文）
                if (mode === 'stream') {
                    console.warn('[导出] SW 流式失败，回退兜底:', streamErr);
                    this.showExportProgress('回退兜底中...', 25);
                    const fbSink = (typeof pako !== 'undefined' && pako.Deflate)
                        ? BackupCore.createWebGzSink(filename)
                        : BackupCore.createWebBlobSink(filename);
                    await BackupCore.streamWrite(fbSink, {
                        localStorage: lsData,
                        trigger: 'manual',
                        onProgress: (p) => this.showExportProgress('正在导出...', 30 + Math.round(p * 65))
                    });
                } else {
                    throw streamErr;
                }
            }

            this.hideExportProgress();
            vibrate();
            const locationText = isAPK ? 'Downloads 目录' : '浏览器下载目录';
            alert(`数据导出成功！\n\n文件: ${filename}\n位置: ${locationText}`);

        } catch (error) {
            console.error('导出数据失败:', error);
            this.hideExportProgress();
            alert('导出失败: ' + (error.message || error));
        } finally {
            this.isExporting = false;
        }
    },

    // 分批导出（兼容模式 v2）：流式分页 + 多文件 gz，移动端大数据也能导出
    // - APK：单文件 v2.0 走 _exportChunkedAPK（APK 无大文件问题）
    // - Web：流式分页游标读 + 每累计 18MB 明文切片 + pako gzip + 多文件下载
    //   * 每文件 v2.1 格式 batchInfo:{batchId, current, isLast}，不写 total
    //   * 首文件含 localStorage；其余仅含 indexedDB 字段
    //   * 末文件 isLast:true，导入侧从 isLast 推算总数
    //   * appendRecord 先 check 后 push 防单条超大记录与已缓冲叠加爆文件（P12）
    async exportDataBatch() {
        if (this.isExporting) {
            console.log('exportDataBatch: 正在导出中，请勿重复点击');
            return;
        }
        this.isExporting = true;

        const isAPK = typeof NativeApp !== 'undefined' && NativeApp.isNative && NativeApp.openExportFile;

        try {
            // APK 端走旧的单文件 _exportChunkedAPK（APK 无大文件下载/parse 问题）
            if (isAPK) {
                this.showExportProgress('正在收集数据...', 0);
                const appDbData = {};
                for (const tableName of BackupCore.APPDB_TABLES) {
                    if (AppDB[tableName]) {
                        try {
                            appDbData[`AppDB_${tableName}`] = await AppDB[tableName].toArray();
                        } catch (e) {
                            console.warn(`[exportDataBatch] 导出 ${tableName} 失败:`, e);
                        }
                    }
                }
                this.showExportProgress('正在收集消息...', 20);
                let messages = [];
                if (typeof ChatDB !== 'undefined' && ChatDB.messages) {
                    messages = await ChatDB.messages.toArray();
                }
                const iflineData = {};
                if (typeof IFLineDB !== 'undefined') {
                    try {
                        for (const t of BackupCore.IFLINEDB_TABLES) {
                            if (IFLineDB[t]) iflineData[`IFLineDB_${t}`] = await IFLineDB[t].toArray();
                        }
                    } catch (e) {
                        console.warn('[exportDataBatch] 导出 IFLineDB 失败:', e);
                    }
                }
                const lsData = BackupCore.collectLocalStorage();
                const timestamp = Date.now();
                await this._exportChunkedAPK(appDbData, messages, iflineData, lsData, timestamp);
                return;
            }

            // Web 端：流式分页 + 多文件 gz
            if (typeof pako === 'undefined' || typeof pako.deflate !== 'function') {
                throw new Error('缺少 pako 压缩库，请刷新页面后重试');
            }

            this.showExportProgress('正在准备...', 0);
            const lsData = BackupCore.collectLocalStorage();
            const timestamp = Date.now();
            const batchId = String(timestamp);
            const basename = `phone-backup-${timestamp}`;
            const SPLIT_BYTES = 18 * 1024 * 1024; // 明文 18MB 阈值（gz 后约 5-7MB）

            // 待导出表清单（顺序：AppDB → ChatDB.messages → IFLineDB，与 backup-core.js streamWrite 一致）
            const tableTargets = [];
            for (const t of BackupCore.APPDB_TABLES) {
                if (typeof AppDB !== 'undefined' && AppDB[t]) {
                    tableTargets.push({ table: AppDB[t], jsonKey: `AppDB_${t}` });
                }
            }
            if (typeof ChatDB !== 'undefined' && ChatDB.messages) {
                tableTargets.push({ table: ChatDB.messages, jsonKey: 'ChatDB_messages' });
            }
            if (typeof IFLineDB !== 'undefined') {
                for (const t of BackupCore.IFLINEDB_TABLES) {
                    if (IFLineDB[t]) tableTargets.push({ table: IFLineDB[t], jsonKey: `IFLineDB_${t}` });
                }
            }

            // 预 count 用于进度估算（count 是 Dexie 索引 O(log n) 操作，开销很小）
            let totalRecords = 0;
            for (const tg of tableTargets) {
                try {
                    totalRecords += await tg.table.count();
                } catch (e) {
                    console.warn(`[exportDataBatch] count 失败 ${tg.jsonKey}:`, e);
                }
            }
            if (totalRecords < 1) totalRecords = 1;

            // 缓冲状态
            let currentTables = {};
            let currentBytes = 0;
            let fileIdx = 0;
            let writtenRecords = 0;
            const downloadedFiles = [];

            const downloadOneFile = async (isLast) => {
                fileIdx++;
                const fileObj = {
                    version: '2.1',
                    exportDate: new Date().toISOString(),
                    batchInfo: { batchId, current: fileIdx, isLast: !!isLast },
                    indexedDB: currentTables
                };
                // 首文件含 localStorage（importData 改造后从首文件提取）
                if (fileIdx === 1 && lsData && Object.keys(lsData).length > 0) {
                    fileObj.localStorage = lsData;
                }
                const json = JSON.stringify(fileObj);
                // 立即清空缓冲让 GC 可回收
                currentTables = {};
                currentBytes = 0;

                // pako 一次性 gzip 压缩 → Blob → 触发下载
                const compressed = pako.deflate(json, { gzip: true });
                const blob = new Blob([compressed], { type: 'application/gzip' });
                const filename = `${basename}-${fileIdx}.json.gz`;
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = filename;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 5000);
                downloadedFiles.push(filename);

                // 下载间隔：让浏览器处理多文件下载（iOS Safari 稳定性）
                await new Promise(r => setTimeout(r, 1500));
            };

            const appendRecord = async (jsonKey, rec) => {
                const recStr = JSON.stringify(rec);
                // P12：先 check 后 push —— 若加入这条会超阈值，先 split 把已有缓冲发出去
                // 防止单条大记录与已累积缓冲叠加产生超大文件（如缓冲 17MB + 单条 30MB = 47MB 文件）
                if (currentBytes > 0 && currentBytes + recStr.length > SPLIT_BYTES) {
                    await downloadOneFile(false);
                }
                if (!currentTables[jsonKey]) currentTables[jsonKey] = [];
                currentTables[jsonKey].push(rec);
                currentBytes += recStr.length;
                writtenRecords++;
                // 每 50 条更新一次进度（避免频繁 DOM 操作拖慢导出）
                if (writtenRecords % 50 === 0) {
                    const progress = 10 + Math.min(0.9, writtenRecords / totalRecords) * 80;
                    this.showExportProgress(`正在导出（已生成 ${Math.max(fileIdx, 1)} 个文件）...`, progress);
                }
            };

            // 主循环：分页游标遍历每张表
            for (const tg of tableTargets) {
                const table = tg.table;
                const jsonKey = tg.jsonKey;
                let pk;
                try {
                    pk = table.schema.primKey.keyPath;
                } catch (e) {
                    console.warn(`[exportDataBatch] 取主键失败 ${jsonKey}:`, e);
                    continue;
                }

                if (Array.isArray(pk)) {
                    // 复合主键（如 novelForwards）：语义小表全量
                    let arr;
                    try {
                        arr = await table.toArray();
                    } catch (e) {
                        console.warn(`[exportDataBatch] toArray 失败 ${jsonKey}:`, e);
                        continue;
                    }
                    for (const rec of arr) await appendRecord(jsonKey, rec);
                } else {
                    // 单字段主键：分页游标
                    let lastKey = null;
                    const LIMIT = 50;
                    while (true) {
                        let batch;
                        try {
                            const coll = (lastKey === null)
                                ? table.orderBy(':id').limit(LIMIT)
                                : table.where(':id').above(lastKey).limit(LIMIT);
                            batch = await coll.toArray();
                        } catch (e) {
                            console.warn(`[exportDataBatch] 读取失败 ${jsonKey}:`, e);
                            break;
                        }
                        if (batch.length === 0) break;
                        for (const rec of batch) await appendRecord(jsonKey, rec);
                        const lastRec = batch[batch.length - 1];
                        const newKey = lastRec ? lastRec[pk] : undefined;
                        if (newKey === undefined || newKey === null) break;
                        lastKey = newKey;
                        await new Promise(r => setTimeout(r, 0));
                    }
                }
            }

            // 收尾：最后一个文件 isLast:true（即使当前缓冲空也要发，标记结束）
            this.showExportProgress('正在生成最后一个文件...', 92);
            await downloadOneFile(true);

            this.hideExportProgress();
            vibrate();
            alert(
                `✅ 分批导出完成！共 ${downloadedFiles.length} 个 .json.gz 文件。\n\n` +
                `文件名前缀：${basename}\n\n` +
                `⚠️ 导入时请同时选择全部 ${downloadedFiles.length} 个文件！`
            );
        } catch (error) {
            console.error('[exportDataBatch] 失败:', error);
            this.hideExportProgress();
            alert('分批导出失败: ' + (error.message || error));
        } finally {
            this.isExporting = false;
        }
    },

    // APK 分块导出（单文件 v2.0 + lsData，1MB JNI 传输）
    async _exportChunkedAPK(appDbData, messages, iflineData, lsData, timestamp) {
        const CHUNK = 1024 * 1024;
        const fileName = `phone-backup-${timestamp}.json`;

        try {
            if (!NativeApp.openExportFile(fileName)) {
                throw new Error('openExportFile 失败');
            }

            const allData = { ...appDbData, ...iflineData };
            allData['ChatDB_messages'] = messages;
            const keys = Object.keys(allData);

            NativeApp.writeExportChunk('{"version":"2.0","exportDate":"' + new Date().toISOString() + '","indexedDB":{');

            let totalChars = 0;
            for (let k = 0; k < keys.length; k++) {
                const key = keys[k];
                const progress = 40 + Math.round((k + 1) / keys.length * 45);
                this.showExportProgress(`正在导出 ${k + 1}/${keys.length}...`, progress);

                const prefix = (k > 0 ? ',' : '') + JSON.stringify(key) + ':';
                NativeApp.writeExportChunk(prefix);

                const valStr = JSON.stringify(allData[key]);
                let cn = 0;
                for (let i = 0; i < valStr.length; i += CHUNK) {
                    if (!NativeApp.writeExportChunk(valStr.substring(i, Math.min(i + CHUNK, valStr.length)))) {
                        throw new Error('writeExportChunk 失败 at ' + key);
                    }
                    if (++cn % 5 === 0) await new Promise(r => setTimeout(r, 0));
                }
                totalChars += valStr.length;

                delete allData[key];
                await new Promise(r => setTimeout(r, 0));
            }

            // 闭合 indexedDB + localStorage 段
            NativeApp.writeExportChunk('},"localStorage":');
            const lsStr = JSON.stringify(lsData || {});
            for (let i = 0; i < lsStr.length; i += CHUNK) {
                if (!NativeApp.writeExportChunk(lsStr.substring(i, Math.min(i + CHUNK, lsStr.length)))) {
                    throw new Error('writeExportChunk localStorage 失败');
                }
            }
            totalChars += lsStr.length;

            // JSON 尾部
            NativeApp.writeExportChunk('}');

            if (!NativeApp.closeExportFile()) {
                throw new Error('closeExportFile 失败');
            }

            const sizeMB = (totalChars / 1024 / 1024).toFixed(2);
            this.hideExportProgress();
            vibrate();
            alert(`数据导出成功！\n\n文件: ${fileName}\n大小: 约 ${sizeMB} MB\n位置: Downloads 目录`);
        } catch (err) {
            try { NativeApp.closeExportFile(); } catch (_) {}
            throw err;
        }
    },

    // Web 下载兜底（Promise 返回，msSaveBlob → download 属性 → _blank 三级回退）
    fallbackWebDownload(content, fileName) {
        return new Promise((resolve, reject) => {
            try {
                const blob = new Blob([content], { type: 'application/json' });
                if (navigator.msSaveBlob) {
                    navigator.msSaveBlob(blob, fileName);
                    resolve();
                    return;
                }
                const a = document.createElement('a');
                const supportsDownload = 'download' in a;
                const url = URL.createObjectURL(blob);
                if (supportsDownload) {
                    a.href = url;
                    a.download = fileName;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    setTimeout(() => {
                        a.click();
                        document.body.removeChild(a);
                        setTimeout(() => {
                            URL.revokeObjectURL(url);
                            resolve();
                        }, 500);
                    }, 100);
                } else {
                    try {
                        a.href = url;
                        a.target = '_blank';
                        a.rel = 'noopener noreferrer';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        setTimeout(() => {
                            URL.revokeObjectURL(url);
                            resolve();
                        }, 1000);
                    } catch (e) {
                        window.open(url, '_blank');
                        setTimeout(() => {
                            URL.revokeObjectURL(url);
                            resolve();
                        }, 2000);
                    }
                }
            } catch (error) {
                reject(error);
            }
        });
    },

    // 显示导入进度浮层
    showImportProgress(text, percent) {
        let overlay = document.getElementById('import-progress-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'import-progress-overlay';
            overlay.innerHTML = `
                <div class="import-progress-box">
                    <div class="import-progress-text">正在导入...</div>
                    <div class="import-progress-bar"><div class="import-progress-fill"></div></div>
                    <div class="import-progress-percent">0%</div>
                </div>
            `;
            overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;';
            const box = overlay.querySelector('.import-progress-box');
            box.style.cssText = 'background:white;padding:24px;border-radius:12px;min-width:280px;text-align:center;';
            const bar = overlay.querySelector('.import-progress-bar');
            bar.style.cssText = 'height:8px;background:#e0e0e0;border-radius:4px;margin:12px 0;overflow:hidden;';
            const fill = overlay.querySelector('.import-progress-fill');
            fill.style.cssText = 'height:100%;background:#07c160;border-radius:4px;transition:width 0.3s;width:0%;';
            document.body.appendChild(overlay);
        }
        overlay.querySelector('.import-progress-text').textContent = text;
        overlay.querySelector('.import-progress-fill').style.width = percent + '%';
        overlay.querySelector('.import-progress-percent').textContent = Math.round(percent) + '%';
        overlay.style.display = 'flex';
    },
    
    // 隐藏导入进度浮层
    hideImportProgress() {
        const overlay = document.getElementById('import-progress-overlay');
        if (overlay) {
            overlay.style.display = 'none';
        }
    },
    
    // 读取文件为 JSON（支持 .json 明文 与 .json.gz gzip 压缩）
    readFileAsJSON(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const buf = new Uint8Array(e.target.result);
                    let text;
                    // gzip magic number: 1f 8b
                    if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
                        if (typeof pako === 'undefined' || !pako.inflate) {
                            throw new Error('缺少 pako 解压库，无法读取 .gz 备份');
                        }
                        text = new TextDecoder('utf-8').decode(pako.inflate(buf));
                    } else {
                        text = new TextDecoder('utf-8').decode(buf);
                    }
                    resolve(JSON.parse(text));
                } catch (err) {
                    reject(new Error(`文件 ${file.name} 解析失败: ${err.message}`));
                }
            };
            reader.onerror = () => reject(new Error(`文件 ${file.name} 读取失败`));
            reader.readAsArrayBuffer(file);
        });
    },
    
    // 导入数据 (支持单文件和多文件)
    async importData(files) {
        // 参数检查：确保 files 是有效的 FileList 或数组
        if (!files || files.length === 0) {
            console.log('[importData] 没有选择文件');
            return;
        }
        
        // 转换 FileList 为数组以便操作
        const fileArray = Array.from(files);

        // localStorage 回滚 snapshot：importV2Data 失败时防止备份内 ls
        // （含 webdav_backup_config 等）永久污染当前设备配置
        let lsSnapshot = null;

        try {
            this.showImportProgress('正在读取文件...', 0);
            
            // 读取所有文件
            // 新 v2.1（含 isLast）：第一趟仅保留 batchInfo + 首文件 localStorage，drop indexedDB
            //   → 避免同时 parse 多文件 indexedDB 撑爆内存（iOS Safari 治本）
            //   → 第二趟 _importV21Streaming 按顺序重新 readFileAsJSON + bulkPut + 释放
            // 旧 v2.0 / 旧 v2.1（无 isLast）：保留全 content 走旧 mergeBatchFiles 路径
            const fileContents = [];
            for (let i = 0; i < fileArray.length; i++) {
                const file = fileArray[i];
                this.showImportProgress(`正在读取文件 ${i + 1}/${fileArray.length}...`, (i / fileArray.length) * 20);
                const content = await this.readFileAsJSON(file);
                content._fileName = file.name; // 记录文件名用于错误提示

                const isNewV21 = content.version === '2.1'
                    && content.batchInfo
                    && content.batchInfo.isLast !== undefined;
                if (isNewV21) {
                    // 仅首文件保留 localStorage（mergeBatchFiles 不合并 ls，新路径从首文件直接取）
                    if (content.batchInfo.current !== 1) content.localStorage = undefined;
                    content.indexedDB = null; // 显式 null 让 GC 可回收
                    content._file = file;     // 保留 file 引用供第二趟 re-read
                    content._isNewV21 = true;
                }
                fileContents.push(content);
            }
            
            this.showImportProgress('正在分析文件...', 25);

            // 分析文件类型
            const singleFile = fileContents.find(f => f.version === '2.0');
            const batchFiles = fileContents.filter(f => f.version === '2.1');
            const newV21Files = fileContents.filter(f => f._isNewV21);
            const oldV21Files = batchFiles.filter(f => !f._isNewV21);

            // 全部都是新 v2.1（含 isLast）→ 走流式逐文件路径（治本 iOS 大数据导入）
            if (newV21Files.length > 0 && newV21Files.length === fileContents.length) {
                lsSnapshot = await this._importV21Streaming(newV21Files, (info) => {
                    return info;
                }, (snap) => { lsSnapshot = snap; });
                // _importV21Streaming 内部已处理 confirm / ls 恢复 / clear / 逐文件 bulkPut / verify / reload
                return;
            }
            // 混合新+老 v2.1 文件：禁止
            if (newV21Files.length > 0 && oldV21Files.length > 0) {
                this.hideImportProgress();
                alert('不能混合选择新旧 v2.1 备份文件！\n\n请确保所选文件来自同一次导出。');
                return;
            }

            let mergedData;
            let importInfo;

            if (fileContents.length === 1 && singleFile) {
                // 单文件 v2.0 格式
                mergedData = singleFile;
                importInfo = '单文件备份 (v2.0)';
            } else if (batchFiles.length > 0) {
                // 老 v2.1 多文件（无 isLast）：走旧 mergeBatchFiles 路径
                this.showImportProgress('正在验证文件完整性...', 30);
                mergedData = await this.mergeBatchFiles(batchFiles);
                importInfo = `分批备份 (v2.1, ${batchFiles.length}个文件)`;
            } else if (fileContents.length === 1 && fileContents[0].version === '1.0') {
                this.hideImportProgress();
                alert('不支持旧版备份格式(v1.0)，仅支持 v2.0 及以上版本！');
                return;
            } else {
                this.hideImportProgress();
                alert('无效的备份文件格式！\n\n请确保选择正确的备份文件。');
                return;
            }
            
            this.hideImportProgress();
            
            // 显示导入信息并确认
            const messageCount = mergedData.indexedDB['ChatDB_messages']?.length || 0;
            const contactCount = mergedData.indexedDB['AppDB_contacts']?.length || 0;
            
            const confirmMsg = `检测到: ${importInfo}\n\n` +
                `包含数据:\n` +
                `- 消息: ${messageCount} 条\n` +
                `- 联系人: ${contactCount} 个\n\n` +
                `导入将覆盖当前所有数据，确定继续吗？`;
            
            if (!confirm(confirmMsg)) {
                return;
            }

            // 恢复 localStorage（全覆盖语义，仅手动导入路径）
            // auto-backup / web-backup 各自维护 ls 恢复策略（含 API key preserve），不在此处理
            // 旧版备份无 localStorage 字段时跳过，不破坏现有 ls
            if (mergedData.localStorage && typeof mergedData.localStorage === 'object'
                && Object.keys(mergedData.localStorage).length > 0) {
                this.showImportProgress('正在恢复设置数据...', 35);
                // 先 snapshot 旧 ls，importV2Data 失败时可回滚（防止备份内
                // webdav_backup_config 等永久污染当前设备配置）
                lsSnapshot = {};
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k !== null) {
                        try {
                            const v = localStorage.getItem(k);
                            if (v !== null) lsSnapshot[k] = v;
                        } catch (_) { /* 单 key 失败跳过 */ }
                    }
                }
                try {
                    localStorage.clear();
                    for (const [k, v] of Object.entries(mergedData.localStorage)) {
                        if (typeof v !== 'string') continue;
                        try { localStorage.setItem(k, v); } catch (e) { /* quota */ }
                    }
                } catch (e) {
                    console.warn('[importData] localStorage 恢复失败:', e);
                }
            }

            // 执行导入
            this.showImportProgress('正在导入数据...', 40);
            await this.importV2Data(mergedData, (progress) => {
                this.showImportProgress('正在导入数据...', 40 + progress * 50);
            });
            
            // 校验数据完整性
            this.showImportProgress('正在校验数据...', 95);
            const verifyResult = await this.verifyImportedData(mergedData);
            
            this.hideImportProgress();
            
            if (verifyResult.success) {
                vibrate();
                alert(`数据导入成功！\n\n` +
                    `✓ 消息: ${verifyResult.actualMessages} 条\n` +
                    `✓ 联系人: ${verifyResult.actualContacts} 个\n\n` +
                    `页面将刷新...`);
            } else {
                vibrate();
                alert(`数据导入完成，但存在差异:\n\n` +
                    `${verifyResult.details.join('\n')}\n\n` +
                    `页面将刷新...`);
            }
            
            setTimeout(() => {
                location.reload();
            }, 1000);
            
        } catch (error) {
            console.error('导入失败:', error);
            // 回滚 localStorage（importV2Data 失败时防止备份内 webdav config 等永久污染）
            if (lsSnapshot) {
                try {
                    localStorage.clear();
                    for (const [k, v] of Object.entries(lsSnapshot)) {
                        try { localStorage.setItem(k, v); } catch (_) { /* quota */ }
                    }
                    console.log('[importData] localStorage 已回滚');
                } catch (e) {
                    console.warn('[importData] localStorage 回滚失败:', e);
                }
            }
            this.hideImportProgress();
            alert('导入失败：' + error.message);
        }
        
        // 清空文件输入
        document.getElementById('import-file-input').value = '';
    },
    
    // 新 v2.1 多文件流式逐文件导入（治本 iOS Safari 大数据 parse 内存爆）
    // 入参 metaFiles：已 drop indexedDB 的 fileContents 数组（每项含 _file / batchInfo / 首文件 localStorage）
    // setLsSnapshot：回调，把 ls 快照传回 importData 让外层 catch 能回滚
    async _importV21Streaming(metaFiles, _unused, setLsSnapshot) {
        // 校验 1：batchId 一致
        const batchId = metaFiles[0].batchInfo.batchId;
        for (const m of metaFiles) {
            if (m.batchInfo.batchId !== batchId) {
                throw new Error(
                    `文件不属于同一批次！\n\n` +
                    `文件 "${m._fileName}" 的 batchId 不匹配。\n` +
                    `请确保选择同一次导出的所有文件。`
                );
            }
        }
        // 校验 2：找 isLast → 推算 total
        const lastFile = metaFiles.find(m => m.batchInfo.isLast === true);
        if (!lastFile) {
            throw new Error('文件不完整：未找到结束标记（isLast）。\n\n请确保选择了导出生成的最后一个文件。');
        }
        const total = lastFile.batchInfo.current;
        // 校验 3：current 1..total 全齐 + 无重复
        const numbers = metaFiles.map(m => m.batchInfo.current).sort((a, b) => a - b);
        if (metaFiles.length !== total) {
            const expected = Array.from({ length: total }, (_, i) => i + 1);
            const missing = expected.filter(n => !numbers.includes(n));
            throw new Error(
                `文件不完整！\n\n` +
                `需要 ${total} 个文件，只选择了 ${metaFiles.length} 个。\n` +
                `缺少: 第 ${missing.join(', ')} 个文件`
            );
        }
        const uniqueNumbers = [...new Set(numbers)];
        if (uniqueNumbers.length !== numbers.length) {
            throw new Error('存在重复的文件序号，请检查选择的文件');
        }
        // 按 current 排序
        metaFiles.sort((a, b) => a.batchInfo.current - b.batchInfo.current);

        // 确认对话框：估算消息/联系人数无法在 drop indexedDB 后给出，简化提示
        this.hideImportProgress();
        const confirmMsg =
            `检测到: 分批备份 (v2.1 流式, ${total} 个文件)\n\n` +
            `导入将覆盖当前所有数据，确定继续吗？`;
        if (!confirm(confirmMsg)) {
            return null;
        }

        // 恢复 localStorage（从首文件提取）+ snapshot 旧 ls 供失败回滚
        let lsSnapshot = null;
        const firstLs = metaFiles[0].localStorage;
        if (firstLs && typeof firstLs === 'object' && Object.keys(firstLs).length > 0) {
            this.showImportProgress('正在恢复设置数据...', 35);
            lsSnapshot = {};
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k !== null) {
                    try {
                        const v = localStorage.getItem(k);
                        if (v !== null) lsSnapshot[k] = v;
                    } catch (_) { /* 单 key 失败跳过 */ }
                }
            }
            // 把 snapshot 同步给外层 importData 的 lsSnapshot，让 catch 能回滚
            if (typeof setLsSnapshot === 'function') setLsSnapshot(lsSnapshot);
            try {
                localStorage.clear();
                for (const [k, v] of Object.entries(firstLs)) {
                    if (typeof v !== 'string') continue;
                    try { localStorage.setItem(k, v); } catch (e) { /* quota */ }
                }
            } catch (e) {
                console.warn('[_importV21Streaming] localStorage 恢复失败:', e);
            }
        }

        // 安全标志：先设置，防中途关闭页面重启时触发数据清除
        await AppDB.appSettings.put({ key: 'initial_data_cleared_v1', value: true });

        // 清空现有数据
        this.showImportProgress('正在清空旧数据...', 38);
        await this.clearAllDataSilent();

        // 第二趟：按序号循环 → re-readFileAsJSON → bulkPut → content 释放
        let totalRecordsImported = 0;
        for (let i = 0; i < metaFiles.length; i++) {
            const meta = metaFiles[i];
            const baseProgress = 40 + (i / metaFiles.length) * 55;
            this.showImportProgress(`正在导入第 ${i + 1}/${metaFiles.length} 个文件...`, baseProgress);
            // 重新 read 单文件（5-7MB gz / 18MB 明文）→ parse 内存峰值 ~90MB（iOS 安全）
            const content = await this.readFileAsJSON(meta._file);
            const recCount = await this._bulkPutSingleFile(content);
            totalRecordsImported += recCount;
            // content 出循环作用域 → GC 可回收（_bulkPutSingleFile 内已置 null）
        }

        // 确保安全标志存在（冗余设置）
        await AppDB.appSettings.put({ key: 'initial_data_cleared_v1', value: true });

        // 校验：v2.1 流式无原始 length 元数据可比对，改用 DB count 显示实际写入数
        this.showImportProgress('正在校验数据...', 95);
        const actualMessages = await ChatDB.messages.count();
        const actualContacts = await AppDB.contacts.count();
        this.hideImportProgress();
        vibrate();
        alert(
            `数据导入成功！\n\n` +
            `✓ 消息: ${actualMessages} 条\n` +
            `✓ 联系人: ${actualContacts} 个\n` +
            `✓ 共导入 ${totalRecordsImported} 条记录（${total} 个分批文件）\n\n` +
            `页面将刷新...`
        );
        setTimeout(() => { location.reload(); }, 1000);
        return lsSnapshot;
    },

    // 单文件 bulkPut + 置 null 释放（_importV21Streaming 第二趟用）
    // 复用方案 D 的"置 null 元素，保留 length"释放模式
    async _bulkPutSingleFile(content) {
        if (!content || !content.indexedDB) return 0;
        let recCount = 0;
        // AppDB 表 + IFLineDB 表 + ChatDB.messages 都在 indexedDB.{key} 下
        for (const key of Object.keys(content.indexedDB)) {
            const arr = content.indexedDB[key];
            if (!Array.isArray(arr) || arr.length === 0) continue;

            let table = null;
            if (key === 'ChatDB_messages') {
                if (typeof ChatDB !== 'undefined' && ChatDB.messages) table = ChatDB.messages;
            } else if (key.startsWith('AppDB_')) {
                const tableName = key.substring(6);
                if (typeof AppDB !== 'undefined' && AppDB[tableName]) table = AppDB[tableName];
            } else if (key.startsWith('IFLineDB_')) {
                const tableName = key.substring(9);
                if (typeof IFLineDB !== 'undefined' && IFLineDB[tableName]) table = IFLineDB[tableName];
            }
            if (!table) {
                console.warn(`[_bulkPutSingleFile] 未知表 ${key}，跳过 ${arr.length} 条`);
                continue;
            }

            // 大批拆 50 条/批写入（iOS IDB transaction 缓冲降 4 倍）
            const batchSize = 50;
            for (let s = 0; s < arr.length; s += batchSize) {
                const batch = arr.slice(s, Math.min(s + batchSize, arr.length));
                try {
                    await table.bulkPut(batch);
                    recCount += batch.length;
                } catch (e) {
                    console.warn(`[_bulkPutSingleFile] ${key} 批次 [${s}-${s + batch.length}] 失败:`, e);
                }
            }
            // 写完置 null 释放本表元素（方案 D 模式）
            for (let j = 0; j < arr.length; j++) arr[j] = null;
            await new Promise(r => setTimeout(r, 0));
        }
        return recCount;
    },

    // 合并分批文件
    async mergeBatchFiles(files) {
        // 验证批次完整性
        if (files.length === 0) {
            throw new Error('没有有效的分批文件');
        }

        const batchId = files[0].batchInfo.batchId;
        const total = files[0].batchInfo.total;
        
        // 检查是否所有文件属于同一批次
        for (const file of files) {
            if (file.batchInfo.batchId !== batchId) {
                throw new Error(
                    `文件不属于同一批次！\n\n` +
                    `文件 "${file._fileName}" 的批次ID不匹配。\n` +
                    `请确保选择同一次导出的所有文件。`
                );
            }
        }
        
        // 检查序号完整性
        const numbers = files.map(f => f.batchInfo.current).sort((a, b) => a - b);
        const expected = Array.from({ length: total }, (_, i) => i + 1);
        
        if (files.length !== total) {
            const missing = expected.filter(n => !numbers.includes(n));
            throw new Error(
                `文件不完整！\n\n` +
                `需要 ${total} 个文件，只选择了 ${files.length} 个。\n` +
                `缺少: 第 ${missing.join(', ')} 个文件`
            );
        }
        
        // 检查是否有重复序号
        const uniqueNumbers = [...new Set(numbers)];
        if (uniqueNumbers.length !== numbers.length) {
            throw new Error('存在重复的文件序号，请检查选择的文件');
        }
        
        // 按序号排序
        files.sort((a, b) => a.batchInfo.current - b.batchInfo.current);
        
        // 合并数据
        const merged = {
            version: '2.0',
            exportDate: files[0].exportDate,
            indexedDB: {}
        };
        
        for (const file of files) {
            for (const [key, value] of Object.entries(file.indexedDB)) {
                if (key === 'ChatDB_messages') {
                    // 消息追加合并
                    merged.indexedDB[key] = (merged.indexedDB[key] || []).concat(value);
                } else {
                    // 其他数据只从第一个文件获取（或覆盖）
                    if (file.batchInfo.current === 1 || !merged.indexedDB[key]) {
                        merged.indexedDB[key] = value;
                    }
                }
            }
        }
        
        console.log(`[导入] 合并完成: ${files.length} 个文件, ${merged.indexedDB['ChatDB_messages']?.length || 0} 条消息`);
        
        return merged;
    },
    
    // 校验导入的数据完整性
    async verifyImportedData(originalData) {
        const result = {
            success: true,
            details: [],
            actualMessages: 0,
            actualContacts: 0
        };
        
        // 校验消息数量
        const expectedMessages = originalData.indexedDB['ChatDB_messages']?.length || 0;
        result.actualMessages = await ChatDB.messages.count();
        
        if (result.actualMessages !== expectedMessages) {
            result.success = false;
            result.details.push(`消息: 预期 ${expectedMessages} 条, 实际 ${result.actualMessages} 条`);
        }
        
        // 校验联系人数量
        const expectedContacts = originalData.indexedDB['AppDB_contacts']?.length || 0;
        result.actualContacts = await AppDB.contacts.count();
        
        if (result.actualContacts !== expectedContacts) {
            result.success = false;
            result.details.push(`联系人: 预期 ${expectedContacts} 个, 实际 ${result.actualContacts} 个`);
        }
        
        return result;
    },
    
    // 导入V2格式数据（支持进度回调）
    async importV2Data(data, onProgress) {
        // 【安全措施】先设置标志，防止导入中途关闭页面后，下次启动时触发数据清除
        await AppDB.appSettings.put({ key: 'initial_data_cleared_v1', value: true });
        
        // 清空现有数据
        await this.clearAllDataSilent();
        
        // 导入AppDB表（完整列表）
        const appDbTables = [
            // 语音缓存
            'voiceCache',
            // 微信 - 联系人与社交
            'contacts', 'personas', 'friendRequests', 'groupChats', 'contactTags',
            // 微信 - 朋友圈
            'moments', 'myMoments', 'contactMoments', 'momentsCover', 'momentGroups',
            // 微信 - 记忆系统
            'memories',
            // 微信 - 线下见面
            'offlineMeetingStates',
            // 微信 - 联系人配置
            'contactSettings', 'contactAddresses',
            // 微信 - 其他数据
            'pinnedChats', 'customEmojis', 'dreams',
            // 钱包
            'wallet', 'bankCards',
            // meet.js - 人设系统
            'likedPersonas', 'worldbooks', 'worldbookCategories',
            // 无尽夏（社交论坛）
            'esPosts', 'esAccounts', 'esNotifications', 'esMessages', 'esSubsections', 'esUsers',
            // 全局配置
            'appSettings',
            // 系统设置
            'weatherData', 'virtualCalendar', 'cssSchemes', 'noteWidgets',
            // 其他应用
            'workRecords', 'traces', 'monitorLists', 'bottles', 'phoneChecks',
            // 眠梦（助眠系统）
            'dreamlandSessions', 'dreamlandSettings', 'dreamlandAssets', 'dreamlandPurchases',
            // 云栖（家园系统）
            'gardenMessages', 'gardenSaves',
            // 本地媒体系统
            'novels', 'novelSettings', 'videos', 'videoSettings', 'comics', 'comicSettings',
            // AI 日程系统
            'aiSchedules', 'scheduleApiConfig',
            // 查手机系统
            'phoneProfiles', 'phoneContacts', 'phoneChatLogs', 'phoneFinance',
            'phoneAlbum', 'phoneSearchHistory', 'phoneMemos', 'phoneCheckLogs',
            'phoneContent', 'phoneEvidence',
            // 关系网系统
            'relationships',
            // 桌宠系统
            'petModels', 'petChats', 'petMemories', 'petPresetMessages',
            // 衣帽间系统
            'wardrobeItems', 'wardrobeOutfits', 'wardrobeDaily', 'wardrobeTrash', 'wardrobeRoomLayout',
            // 监视机器人系统
            'spyRobots', 'spyReports', 'spyUpgrade',
            // 小说转发注入（v17）
            'novelForwards',
            // 感知刺激值引擎（v18）
            'stimulusStates',
            // 记忆系统五层架构（v19）
            'core_memories', 'semantic_memories', 'emotional_memories',
            'self_memories', 'emotional_baselines', 'consolidated_memories',
            // 共伴音乐系统（v20）
            'musics', 'musicPlaylists', 'musicSettings',
            // 线下背景音/白噪音（v21）
            'ambientSounds',
            // 情事了了 - 数字创作 HTML（v22）
            'qingshiProcessed', 'qingshiBooks', 'qingshiChapters', 'qingshiDesign', 'qingshiAnnotations',
            // 情事了了 - 邮件发送日志（v23 + v25 索引扩展）
            'qingshiEmailLog',
            // 情事了了 - 定时寄信（v24）
            'qingshiEmailSchedules',
            // 物欲系统（v26）
            'wuyuItems', 'wuyuActive',
            // char 相册系统（v27）
            'charAlbumCategories', 'charAlbumImages',
            // 宴卡 - HTML 游戏卡带库（v28）
            'cartGames',
            // 宴卡 - char 游戏行动/独白日志（v29）
            'cartGameLogs'
        ];

        // 导入 AppDB 表（占进度 0-30%）
        const tableCount = appDbTables.length;
        for (let i = 0; i < tableCount; i++) {
            const tableName = appDbTables[i];
            const key = `AppDB_${tableName}`;
            if (data.indexedDB[key] && AppDB[tableName]) {
                const arr = data.indexedDB[key];
                try {
                    await AppDB[tableName].bulkPut(arr);
                } catch (e) {
                    console.warn(`导入 ${tableName} 失败:`, e);
                }
                // 写完置 null 释放每条记录（含 base64 头像/图片等大对象），
                // arr.length 不变 → verifyImportedData 读 AppDB_contacts.length 仍正确
                for (let j = 0; j < arr.length; j++) arr[j] = null;
            }
            onProgress?.((i / tableCount) * 0.3);
        }
        
        // 导入ChatDB消息（分批写入，占进度 30-95%）
        if (data.indexedDB['ChatDB_messages'] && typeof ChatDB !== 'undefined' && ChatDB.messages) {
            const messages = data.indexedDB['ChatDB_messages'];
            const batchSize = 50; // 200→50：iOS IDB transaction 缓冲降 4 倍更稳
            const totalBatches = Math.ceil(messages.length / batchSize);
            
            console.log(`[importV2Data] 开始分批导入消息: ${messages.length} 条, ${totalBatches} 批`);
            
            for (let i = 0; i < totalBatches; i++) {
                const start = i * batchSize;
                const end = Math.min(start + batchSize, messages.length);
                const batch = messages.slice(start, end);

                try {
                    // 使用 bulkPut 替代 bulkAdd，避免重复ID导致失败
                    await ChatDB.messages.bulkPut(batch);
                } catch (e) {
                    console.warn(`导入消息批次 ${i + 1}/${totalBatches} 失败:`, e);
                }

                // 本批写完置 null 释放本批消息引用（含图片消息 base64 等大字段），
                // messages 数组 length 不变 → verifyImportedData 读 ChatDB_messages.length 仍正确
                for (let j = start; j < end; j++) messages[j] = null;

                // 更新进度 (30% - 95%)
                onProgress?.(0.3 + ((i + 1) / totalBatches) * 0.65);

                // 让出主线程，防止UI冻结
                await new Promise(r => setTimeout(r, 0));
            }
        }
        
        // 导入 IFLineDB 数据
        if (typeof IFLineDB !== 'undefined') {
            const iflineTables = ['messages', 'sessions', 'activeState'];
            for (const tableName of iflineTables) {
                const key = `IFLineDB_${tableName}`;
                if (data.indexedDB[key] && IFLineDB[tableName]) {
                    const arr = data.indexedDB[key];
                    try {
                        await IFLineDB[tableName].bulkPut(arr);
                        console.log(`[importV2Data] IFLineDB.${tableName}: ${arr.length} 条`);
                    } catch (e) {
                        console.warn(`导入 IFLineDB.${tableName} 失败:`, e);
                    }
                    // 写完置 null 释放本表元素，arr.length 不变
                    for (let j = 0; j < arr.length; j++) arr[j] = null;
                }
            }
        }
        
        // 确保标志存在（冗余设置，确保安全）
        await AppDB.appSettings.put({ key: 'initial_data_cleared_v1', value: true });
        onProgress?.(1);
        console.log('[importV2Data] 数据导入完成，安全标志已确认');
    },
    
    // 静默清除所有数据（不提示，用于导入前）
    async clearAllDataSilent() {
        // 清空AppDB所有表（完整列表）
        const appDbTables = [
            // 语音缓存
            'voiceCache',
            // 微信 - 联系人与社交
            'contacts', 'personas', 'friendRequests', 'groupChats', 'contactTags',
            // 微信 - 朋友圈
            'moments', 'myMoments', 'contactMoments', 'momentsCover', 'momentGroups',
            // 微信 - 记忆系统
            'memories',
            // 微信 - 线下见面
            'offlineMeetingStates',
            // 微信 - 联系人配置
            'contactSettings', 'contactAddresses',
            // 微信 - 其他数据
            'pinnedChats', 'customEmojis', 'dreams',
            // 钱包
            'wallet', 'bankCards',
            // meet.js - 人设系统
            'likedPersonas', 'worldbooks', 'worldbookCategories',
            // 无尽夏（社交论坛）
            'esPosts', 'esAccounts', 'esNotifications', 'esMessages', 'esSubsections', 'esUsers',
            // 全局配置
            'appSettings',
            // 系统设置
            'weatherData', 'virtualCalendar', 'cssSchemes', 'noteWidgets',
            // 其他应用
            'workRecords', 'traces', 'monitorLists', 'bottles', 'phoneChecks',
            // 眠梦（助眠系统）
            'dreamlandSessions', 'dreamlandSettings', 'dreamlandAssets', 'dreamlandPurchases',
            // 云栖（家园系统）
            'gardenMessages', 'gardenSaves',
            // 本地媒体系统
            'novels', 'novelSettings', 'videos', 'videoSettings', 'comics', 'comicSettings',
            // AI 日程系统
            'aiSchedules', 'scheduleApiConfig',
            // 查手机系统
            'phoneProfiles', 'phoneContacts', 'phoneChatLogs', 'phoneFinance',
            'phoneAlbum', 'phoneSearchHistory', 'phoneMemos', 'phoneCheckLogs',
            'phoneContent', 'phoneEvidence',
            // 关系网系统
            'relationships',
            // 桌宠系统
            'petModels', 'petChats', 'petMemories', 'petPresetMessages',
            // 衣帽间系统
            'wardrobeItems', 'wardrobeOutfits', 'wardrobeDaily', 'wardrobeTrash', 'wardrobeRoomLayout',
            // 监视机器人系统
            'spyRobots', 'spyReports', 'spyUpgrade',
            // 小说转发注入（v17）
            'novelForwards',
            // 感知刺激值引擎（v18）
            'stimulusStates',
            // 记忆系统五层架构（v19）
            'core_memories', 'semantic_memories', 'emotional_memories',
            'self_memories', 'emotional_baselines', 'consolidated_memories',
            // 共伴音乐系统（v20）
            'musics', 'musicPlaylists', 'musicSettings',
            // 线下背景音/白噪音（v21）
            'ambientSounds',
            // 情事了了 - 数字创作 HTML（v22）
            'qingshiProcessed', 'qingshiBooks', 'qingshiChapters', 'qingshiDesign', 'qingshiAnnotations',
            // 情事了了 - 邮件发送日志（v23 + v25 索引扩展）
            'qingshiEmailLog',
            // 情事了了 - 定时寄信（v24）
            'qingshiEmailSchedules',
            // 物欲系统（v26）
            'wuyuItems', 'wuyuActive',
            // char 相册系统（v27）
            'charAlbumCategories', 'charAlbumImages',
            // 宴卡 - HTML 游戏卡带库（v28）
            'cartGames',
            // 宴卡 - char 游戏行动/独白日志（v29）
            'cartGameLogs'
        ];

        for (const tableName of appDbTables) {
            if (AppDB[tableName]) {
                try {
                    await AppDB[tableName].clear();
                } catch (e) {
                    console.warn(`清空 ${tableName} 失败:`, e);
                }
            }
        }
        
        // 清空ChatDB消息
        if (typeof ChatDB !== 'undefined' && ChatDB.messages) {
            await ChatDB.messages.clear();
        }
        
        // 清空IFLineDB所有表
        if (typeof IFLineDB !== 'undefined') {
            const iflineTables = ['messages', 'sessions', 'activeState'];
            for (const tableName of iflineTables) {
                if (IFLineDB[tableName]) {
                    try {
                        await IFLineDB[tableName].clear();
                    } catch (e) {
                        console.warn(`清空 IFLineDB.${tableName} 失败:`, e);
                    }
                }
            }
        }
    },
    
    // 清除所有数据
    async clearAllData() {
        if (confirm('确定要清除所有数据吗？此操作不可恢复！')) {
            if (confirm('再次确认：这将清除所有设置、聊天记录和自定义内容！')) {
                await this.clearAllDataSilent();
                vibrate();
                alert('所有数据已清除！页面将刷新...');
                setTimeout(() => {
                    location.reload();
                }, 1000);
            }
        }
    },
    
    // 显示调试数据
    async showDebugData() {
        try {
            // 1. IndexedDB消息
            const allMessages = await ChatDB.messages.toArray();
            const uniqueContactIds = [...new Set(allMessages.map(m => m.contactId))];
            
            // 2. IndexedDB数据
            const wechatContacts = await AppDB.contacts.toArray();
            const meetPersonas = await AppDB.personas.toArray();
            
            // 构建调试报告
            let report = '';
            
            report += '=== 1. IndexedDB消息数据 ===\n\n';
            report += `总消息数: ${allMessages.length}\n`;
            report += `唯一contactId数量: ${uniqueContactIds.length}\n`;
            report += `contactId列表:\n`;
            uniqueContactIds.forEach(id => {
                report += `  - ${id} (类型: ${typeof id})\n`;
            });
            
            if (allMessages.length > 0) {
                report += `\n第1条消息完整结构:\n`;
                report += JSON.stringify(allMessages[0], null, 2) + '\n';
            }
            
            report += '\n=== 2. wechat_contacts数据 ===\n\n';
            report += `数量: ${wechatContacts.length}\n`;
            if (wechatContacts.length > 0) {
                report += `\n完整结构:\n`;
                report += JSON.stringify(wechatContacts[0], null, 2) + '\n';
                report += `\n所有字段名: ${Object.keys(wechatContacts[0]).join(', ')}\n`;
            } else {
                report += '(空数组)\n';
            }
            
            report += '\n=== 3. meet_custom_personas数据 ===\n\n';
            report += `数量: ${meetPersonas.length}\n`;
            if (meetPersonas.length > 0) {
                report += `\n完整结构:\n`;
                report += JSON.stringify(meetPersonas[0], null, 2) + '\n';
                report += `\n所有字段名: ${Object.keys(meetPersonas[0]).join(', ')}\n`;
            } else {
                report += '(空数组)\n';
            }
            
            report += '\n=== 4. 类型匹配检查 ===\n\n';
            
            // 检查每个消息contactId能否在联系人中找到
            uniqueContactIds.forEach(msgId => {
                report += `消息contactId ${msgId} (${typeof msgId}):\n`;
                
                // 尝试所有可能的字段和比较方式
                const wechatMatch = wechatContacts.find(c => 
                    c.contactId == msgId || c.id == msgId || c.personaId == msgId
                );
                const meetMatch = meetPersonas.find(p => 
                    p.id == msgId || p.contactId == msgId || p.personaId == msgId
                );
                
                report += `  wechat匹配: ${wechatMatch ? '✓找到' : '✗未找到'}\n`;
                report += `  meet匹配: ${meetMatch ? '✓找到' : '✗未找到'}\n`;
                
                if (wechatMatch) {
                    report += `  wechat数据: ${JSON.stringify(wechatMatch)}\n`;
                }
                if (meetMatch) {
                    report += `  meet数据: ${JSON.stringify(meetMatch)}\n`;
                }
                report += '\n';
            });
            
            report += '\n=== 5. IndexedDB appSettings Keys ===\n\n';
            const allSettings = await AppDB.appSettings.toArray();
            const settingKeys = allSettings.map(s => s.key);
            report += settingKeys.join('\n') + '\n';
            
            // 创建调试面板
            const panel = document.createElement('div');
            panel.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0,0,0,0.95);
                z-index: 99999;
                display: flex;
                flex-direction: column;
                color: #0f0;
                font-family: monospace;
                font-size: 12px;
            `;
            
            panel.innerHTML = `
                <div style="padding: 15px; background: #000; border-bottom: 2px solid #0f0; display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-weight: bold;">🔍 调试数据</span>
                    <button id="close-debug-panel" style="background: #f00; color: #fff; border: none; padding: 8px 15px; border-radius: 5px; font-size: 14px;">关闭</button>
                </div>
                <div style="flex: 1; overflow-y: auto; padding: 15px;">
                    <pre style="white-space: pre-wrap; word-wrap: break-word; margin: 0;">${report}</pre>
                </div>
                <div style="padding: 10px; background: #000; border-top: 2px solid #0f0; text-align: center; font-size: 10px;">
                    请截图此页面全部内容并发送
                </div>
            `;
            
            document.body.appendChild(panel);
            
            document.getElementById('close-debug-panel').addEventListener('click', () => {
                document.body.removeChild(panel);
            });
            
            console.log('调试数据:', {
                messages: allMessages,
                wechat: wechatContacts,
                meet: meetPersonas
            });
            
        } catch (error) {
            alert('调试失败: ' + error.message + '\n\n' + error.stack);
        }
    },
    
    // 获取AI配置（供其他模块使用）
    async getAiConfig() {
        const apiUrl = (await AppDB.appSettings.get('ai-api-url'))?.value || '';
        return {
            apiUrl,
            apiKey: (await AppDB.appSettings.get('ai-api-key'))?.value || '',
            modelName: (await AppDB.appSettings.get('ai-model-name'))?.value || 'gpt-3.5-turbo',
            temperature: parseInt((await AppDB.appSettings.get('ai-temperature'))?.value || '7') / 10,
            provider: typeof detectApiProvider === 'function' ? detectApiProvider(apiUrl) : 'openai-compatible'
        };
    }
};
window.SettingsManager = SettingsManager;

// 初始化设置管理器
SettingsManager.init();

// ===== API报错记录管理器 =====
const ApiErrorLogger = {
    MAX_LOGS: 50,
    
    // 错误类型对照表（关键词 → 建议）
    ERROR_SUGGESTIONS: {
        // 状态码
        '400': { type: '请求格式错误', suggestion: '检查模型名称是否正确，或请求参数是否合法' },
        '401': { type: '认证失败', suggestion: 'API密钥无效或已过期，请检查并重新输入' },
        '402': { type: '付费要求', suggestion: 'API账户余额不足，请去API站点充值' },
        '403': { type: '禁止访问', suggestion: 'API密钥无权限或IP被限制，请联系API提供商' },
        '404': { type: '未找到', suggestion: 'API地址或模型名称错误，请重新测试连接' },
        '413': { type: '请求过大', suggestion: '消息或图片太大，请减少上下文长度或图片数量' },
        '429': { type: '请求过多', suggestion: '超出频率限制，请等待几分钟后重试' },
        '500': { type: '服务器错误', suggestion: 'API站点内部问题，请稍后重试或更换站点' },
        '502': { type: '网关错误', suggestion: 'API站点不稳定，请稍后重试' },
        '503': { type: '服务不可用', suggestion: 'API站点维护或过载，请稍后重试或更换站点' },
        '504': { type: '网关超时', suggestion: '请求超时，请检查网络或稍后重试' },
        // 关键词
        'invalid_api_key': { type: 'API密钥无效', suggestion: '请重新复制粘贴正确的API Key' },
        'model_not_found': { type: '模型不存在', suggestion: '重新测试连接，从列表中选择可用模型' },
        'does not exist': { type: '模型不存在', suggestion: '该模型在此API站点不可用，请选择其他模型' },
        'context_length': { type: '上下文超长', suggestion: '在聊天设置中减少"上下文条数"，或清理部分聊天记录' },
        'max.*token': { type: 'Token超限', suggestion: '请求或回复过长，尝试减少上下文条数' },
        'insufficient_quota': { type: '余额不足', suggestion: '请去API站点充值后重试' },
        'rate_limit': { type: '频率限制', suggestion: '请求太频繁，请降低发送频率' },
        'content_filter': { type: '内容审核', suggestion: '消息内容触发了安全过滤，请修改后重试' },
        'timeout': { type: '请求超时', suggestion: '网络不稳定，请检查网络后重试' },
        'network': { type: '网络错误', suggestion: '无法连接到API服务器，请检查网络' },
        'cors': { type: '跨域错误', suggestion: 'API不支持浏览器直接访问，请检查API地址' },
        'fetch': { type: '请求失败', suggestion: '无法发送请求，请检查网络连接' },
        'json': { type: '解析错误', suggestion: 'API返回格式异常，可能是站点问题' },
        'unauthorized': { type: '未授权', suggestion: 'API密钥无效，请检查是否正确' },
        'forbidden': { type: '禁止访问', suggestion: '无权访问，请检查API密钥权限' }
    },

    // 初始化
    async init() {
        await this.renderLogs();
        this.bindEvents();
    },

    // 绑定事件
    bindEvents() {
        const clearBtn = document.getElementById('clear-api-error-logs');
        if (clearBtn) {
            clearBtn.addEventListener('click', async () => {
                if (confirm('确定要清空所有API报错记录吗？')) {
                    await this.clearLogs();
                    vibrate();
                }
            });
        }
        
        const viewAllBtn = document.getElementById('view-all-api-errors');
        if (viewAllBtn) {
            viewAllBtn.addEventListener('click', () => {
                this.showAllLogsModal();
                vibrate();
            });
        }
    },

    // 记录错误
    async logError(source, error, requestInfo = {}) {
        try {
            const record = await AppDB.appSettings.get('api-error-logs');
            let logs = record?.value?.logs || [];
            
            // 解析错误信息
            const errorInfo = this.parseError(error, requestInfo);
            
            // 创建日志条目
            const logEntry = {
                id: Date.now(),
                timestamp: new Date().toLocaleString('zh-CN'),
                source: source,
                statusCode: errorInfo.statusCode,
                errorType: errorInfo.errorType,
                errorMessage: errorInfo.message,
                suggestion: errorInfo.suggestion,
                endpoint: requestInfo.endpoint || '',
                model: requestInfo.model || ''
            };
            
            // 添加到开头
            logs.unshift(logEntry);
            
            // 限制数量
            if (logs.length > this.MAX_LOGS) {
                logs = logs.slice(0, this.MAX_LOGS);
            }
            
            // 保存
            await AppDB.appSettings.put({
                key: 'api-error-logs',
                value: { logs }
            });
            
            // 更新显示
            this.renderLogs();
            
            console.log('[ApiErrorLogger] 已记录错误:', logEntry);
            
        } catch (e) {
            console.error('[ApiErrorLogger] 记录错误失败:', e);
        }
    },

    // 解析错误信息
    parseError(error, requestInfo) {
        let statusCode = '';
        let message = '';
        let errorType = '未知错误';
        let suggestion = '请检查API配置是否正确';
        
        // 提取错误信息
        if (typeof error === 'string') {
            message = error;
        } else if (error instanceof Error) {
            message = error.message || error.toString();
        } else if (error?.message) {
            message = error.message;
        } else {
            message = JSON.stringify(error);
        }
        
        // 提取状态码
        const statusMatch = message.match(/\b([45]\d{2})\b/);
        if (statusMatch) {
            statusCode = statusMatch[1];
        }
        
        // 匹配错误类型和建议
        const lowerMessage = message.toLowerCase();
        
        // 先按状态码匹配
        if (statusCode && this.ERROR_SUGGESTIONS[statusCode]) {
            errorType = this.ERROR_SUGGESTIONS[statusCode].type;
            suggestion = this.ERROR_SUGGESTIONS[statusCode].suggestion;
        }
        
        // 再按关键词匹配（可能更精确）
        for (const [keyword, info] of Object.entries(this.ERROR_SUGGESTIONS)) {
            if (keyword.match(/^\d{3}$/)) continue; // 跳过状态码
            
            try {
                const regex = new RegExp(keyword, 'i');
                if (regex.test(lowerMessage)) {
                    errorType = info.type;
                    suggestion = info.suggestion;
                    break;
                }
            } catch {
                if (lowerMessage.includes(keyword.toLowerCase())) {
                    errorType = info.type;
                    suggestion = info.suggestion;
                    break;
                }
            }
        }
        
        return { statusCode, message, errorType, suggestion };
    },

    // 渲染日志列表（设置页显示最近3条）
    async renderLogs() {
        const container = document.getElementById('api-error-logs-list');
        const emptyTip = document.getElementById('api-error-logs-empty');
        const viewAllBtn = document.getElementById('view-all-api-errors');
        
        if (!container) return;
        
        const record = await AppDB.appSettings.get('api-error-logs');
        const logs = record?.value?.logs || [];
        
        if (logs.length === 0) {
            container.innerHTML = '';
            if (emptyTip) emptyTip.style.display = 'block';
            if (viewAllBtn) viewAllBtn.style.display = 'none';
            return;
        }
        
        if (emptyTip) emptyTip.style.display = 'none';
        if (viewAllBtn) {
            viewAllBtn.style.display = logs.length > 3 ? 'block' : 'none';
            viewAllBtn.textContent = `查看全部 ${logs.length} 条记录`;
        }
        
        // 只显示最近3条
        const recentLogs = logs.slice(0, 3);
        
        container.innerHTML = recentLogs.map(log => `
            <div class="api-error-log-item">
                <div class="api-error-log-header">
                    <span class="api-error-log-icon">⚠️</span>
                    <span class="api-error-log-time">${log.timestamp}</span>
                    <span class="api-error-log-source">${log.source}</span>
                </div>
                <div class="api-error-log-content">
                    <div class="api-error-log-status">
                        ${log.statusCode ? `<span class="status-code">${log.statusCode}</span>` : ''}
                        <span class="error-type">${log.errorType}</span>
                    </div>
                    <div class="api-error-log-message">${this.escapeHtml(log.errorMessage)}</div>
                    ${log.model ? `<div class="api-error-log-model">模型: ${log.model}</div>` : ''}
                </div>
                <div class="api-error-log-suggestion">
                    <span class="suggestion-icon">💡</span>
                    <span class="suggestion-text">${log.suggestion}</span>
                </div>
            </div>
        `).join('');
    },

    // 显示所有日志弹窗
    async showAllLogsModal() {
        const record = await AppDB.appSettings.get('api-error-logs');
        const logs = record?.value?.logs || [];
        
        // 创建弹窗
        let modal = document.getElementById('api-error-logs-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'api-error-logs-modal';
            modal.className = 'api-error-modal';
            document.body.appendChild(modal);
        }
        
        modal.innerHTML = `
            <div class="api-error-modal-content">
                <div class="api-error-modal-header">
                    <h3>API报错记录 (${logs.length}条)</h3>
                    <button class="api-error-modal-close" onclick="document.getElementById('api-error-logs-modal').style.display='none'">✕</button>
                </div>
                <div class="api-error-modal-body">
                    ${logs.map(log => `
                        <div class="api-error-log-item">
                            <div class="api-error-log-header">
                                <span class="api-error-log-icon">⚠️</span>
                                <span class="api-error-log-time">${log.timestamp}</span>
                                <span class="api-error-log-source">${log.source}</span>
                            </div>
                            <div class="api-error-log-content">
                                <div class="api-error-log-status">
                                    ${log.statusCode ? `<span class="status-code">${log.statusCode}</span>` : ''}
                                    <span class="error-type">${log.errorType}</span>
                                </div>
                                <div class="api-error-log-message">${this.escapeHtml(log.errorMessage)}</div>
                                ${log.model ? `<div class="api-error-log-model">模型: ${log.model}</div>` : ''}
                            </div>
                            <div class="api-error-log-suggestion">
                                <span class="suggestion-icon">💡</span>
                                <span class="suggestion-text">${log.suggestion}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
        
        modal.style.display = 'flex';
        
        // 点击背景关闭
        modal.onclick = (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        };
    },

    // 清空日志
    async clearLogs() {
        await AppDB.appSettings.put({
            key: 'api-error-logs',
            value: { logs: [] }
        });
        this.renderLogs();
    },

    // HTML转义
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

// 初始化API报错记录管理器（等待数据库就绪）
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // 等待数据库就绪
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
        await ApiErrorLogger.init();
    } catch (e) {
        console.warn('[ApiErrorLogger] 初始化失败:', e);
    }
});

// ===== 启动时应用悬浮按钮透明度（全局常态化）=====
document.addEventListener('DOMContentLoaded', async () => {
    try {
        if (window.AppDBReady) {
            await window.AppDBReady;
        }
        if (typeof AppDB === 'undefined' || !AppDB.appSettings) return;
        const rec = await AppDB.appSettings.get('float_btn_opacity');
        const raw = rec?.value ?? '100';
        const pct = parseInt(raw, 10);
        const clamped = Math.min(100, Math.max(0, Number.isNaN(pct) ? 100 : pct));
        document.body.style.setProperty('--float-btn-opacity', String(clamped / 100));
    } catch (e) {
        console.warn('[float-btn-opacity] init failed', e);
    }
});

// 暴露到全局供其他模块调用
window.ApiErrorLogger = ApiErrorLogger;

// ===== API预设管理 =====
const ApiPresetManager = {
    presets: [],
    activePresetId: null,
    editingPresetId: null,  // 正在编辑的预设ID
    
    // 初始化
    async init() {
        await this.loadPresets();
        await this.migrateIfNeeded();
        this.renderPresetSelect();
        this.bindEvents();
    },
    
    // 从IndexedDB加载预设
    async loadPresets() {
        try {
            const record = await AppDB.appSettings.get('api-presets');
            if (record?.value) {
                this.presets = record.value.presets || [];
                this.activePresetId = record.value.activePresetId || null;
            }
        } catch (e) {
            console.error('加载API预设失败:', e);
        }
    },
    
    // 首次迁移：将现有配置复制为预设（不修改原配置）
    async migrateIfNeeded() {
        // 已有预设数据，跳过迁移
        const record = await AppDB.appSettings.get('api-presets');
        if (record) return;
        
        // 读取现有配置
        const apiUrl = (await AppDB.appSettings.get('ai-api-url'))?.value;
        const apiKey = (await AppDB.appSettings.get('ai-api-key'))?.value;
        const modelName = (await AppDB.appSettings.get('ai-model-name'))?.value;
        const temperature = (await AppDB.appSettings.get('ai-temperature'))?.value || '7';
        
        // 仅当有现有配置时才创建默认预设
        if (apiUrl && apiKey) {
            const defaultPreset = {
                id: 'preset_default_' + Date.now(),
                name: '默认配置',
                apiUrl,
                apiKey,
                modelName: modelName || '',
                temperature,
                createdAt: Date.now()
            };
            this.presets = [defaultPreset];
            this.activePresetId = defaultPreset.id;
            await this.savePresets();
            console.log('✅ 已将现有API配置迁移为默认预设');
        }
    },
    
    // 保存预设列表到IndexedDB
    async savePresets() {
        try {
            await AppDB.appSettings.put({
                key: 'api-presets',
                value: {
                    presets: this.presets,
                    activePresetId: this.activePresetId
                }
            });
        } catch (e) {
            console.error('保存API预设失败:', e);
        }
    },
    
    // 渲染预设下拉框
    renderPresetSelect() {
        const select = document.getElementById('api-preset-select');
        if (!select) return;
        
        // 保留第一个占位选项
        select.innerHTML = '<option value="">-- 选择预设快速填充 --</option>';
        
        // 添加所有预设
        this.presets.forEach(preset => {
            const option = document.createElement('option');
            option.value = preset.id;
            option.textContent = preset.name;
            select.appendChild(option);
        });
    },
    
    // 切换预设（仅填充表单，不写数据库）
    switchPreset(presetId) {
        const preset = this.presets.find(p => p.id === presetId);
        if (!preset) return;
        
        // 填充表单
        const apiUrlInput = document.getElementById('api-url');
        const apiKeyInput = document.getElementById('api-key');
        const temperatureInput = document.getElementById('temperature');
        const temperatureValue = document.getElementById('temperature-value');
        const modelSelect = document.getElementById('model-name');
        const modelContainer = document.getElementById('model-select-container');
        
        if (apiUrlInput) apiUrlInput.value = preset.apiUrl || '';
        if (apiKeyInput) apiKeyInput.value = preset.apiKey || '';
        
        if (temperatureInput) {
            temperatureInput.value = preset.temperature || '7';
            if (temperatureValue) {
                temperatureValue.textContent = (parseInt(preset.temperature || '7') / 10).toFixed(1);
            }
        }
        
        // 处理模型选择框
        if (preset.modelName && modelSelect && modelContainer) {
            modelContainer.style.display = 'block';
            modelSelect.innerHTML = '';
            const option = document.createElement('option');
            option.value = preset.modelName;
            option.textContent = preset.modelName;
            modelSelect.appendChild(option);
            modelSelect.value = preset.modelName;
        }
        
        vibrate();
    },
    
    // 保存当前表单为新预设
    async saveCurrentAsPreset() {
        const apiUrl = document.getElementById('api-url')?.value?.trim() || '';
        const apiKey = document.getElementById('api-key')?.value?.trim() || '';
        const modelName = document.getElementById('model-name')?.value || '';
        const temperature = document.getElementById('temperature')?.value || '7';
        
        if (!apiUrl || !apiKey) {
            alert('请先填写API地址和密钥');
            return;
        }
        
        // 提示输入预设名称
        const name = prompt('请输入预设名称:', `预设 ${this.presets.length + 1}`);
        if (!name || !name.trim()) return;
        
        const newPreset = {
            id: 'preset_' + Date.now(),
            name: name.trim(),
            apiUrl,
            apiKey,
            modelName,
            temperature,
            createdAt: Date.now()
        };
        
        this.presets.push(newPreset);
        await this.savePresets();
        this.renderPresetSelect();
        
        vibrate();
        alert(`预设「${name.trim()}」已保存！`);
    },
    
    // 删除预设
    async deletePreset(presetId) {
        // 禁止删除最后一个预设
        if (this.presets.length <= 1) {
            alert('至少保留一个预设配置');
            return;
        }
        
        const preset = this.presets.find(p => p.id === presetId);
        if (!preset) return;
        
        if (!confirm(`确定要删除预设「${preset.name}」吗？`)) return;
        
        this.presets = this.presets.filter(p => p.id !== presetId);
        
        // 如果删除的是当前激活的预设，清除激活状态
        if (this.activePresetId === presetId) {
            this.activePresetId = null;
        }
        
        await this.savePresets();
        this.renderPresetSelect();
        this.renderPresetList();
        
        vibrate();
    },
    
    // 打开编辑预设弹窗
    openEditPreset(presetId) {
        const preset = this.presets.find(p => p.id === presetId);
        if (!preset) return;
        
        this.editingPresetId = presetId;
        
        document.getElementById('preset-edit-name').value = preset.name || '';
        document.getElementById('preset-edit-url').value = preset.apiUrl || '';
        document.getElementById('preset-edit-key').value = preset.apiKey || '';
        document.getElementById('preset-edit-model').value = preset.modelName || '';
        document.getElementById('preset-edit-title').textContent = '编辑预设';
        
        document.getElementById('preset-edit-modal').style.display = 'flex';
        vibrate();
    },
    
    // 保存编辑的预设
    async saveEditedPreset() {
        if (!this.editingPresetId) return;
        
        const name = document.getElementById('preset-edit-name')?.value?.trim();
        const apiUrl = document.getElementById('preset-edit-url')?.value?.trim();
        const apiKey = document.getElementById('preset-edit-key')?.value?.trim();
        const modelName = document.getElementById('preset-edit-model')?.value?.trim();
        
        if (!name) {
            alert('请输入预设名称');
            return;
        }
        
        if (!apiUrl || !apiKey) {
            alert('请填写API地址和密钥');
            return;
        }
        
        const presetIndex = this.presets.findIndex(p => p.id === this.editingPresetId);
        if (presetIndex === -1) return;
        
        // 更新预设
        this.presets[presetIndex] = {
            ...this.presets[presetIndex],
            name,
            apiUrl,
            apiKey,
            modelName,
            updatedAt: Date.now()
        };
        
        await this.savePresets();
        this.renderPresetSelect();
        this.renderPresetList();
        
        // 关闭弹窗
        document.getElementById('preset-edit-modal').style.display = 'none';
        this.editingPresetId = null;
        
        vibrate();
        alert('预设已更新！');
    },
    
    // 渲染预设管理列表
    renderPresetList() {
        const listContainer = document.getElementById('preset-list');
        const emptyTip = document.getElementById('preset-empty');
        
        if (!listContainer) return;
        
        if (this.presets.length === 0) {
            listContainer.style.display = 'none';
            if (emptyTip) emptyTip.style.display = 'block';
            return;
        }
        
        listContainer.style.display = 'flex';
        if (emptyTip) emptyTip.style.display = 'none';
        
        listContainer.innerHTML = this.presets.map(preset => {
            // 隐藏部分API密钥
            const maskedKey = preset.apiKey ? 
                preset.apiKey.substring(0, 8) + '****' + preset.apiKey.slice(-4) : '';
            
            return `
                <div class="preset-item" data-id="${preset.id}">
                    <div class="preset-item-info">
                        <div class="preset-item-name">${this.escapeHtml(preset.name)}</div>
                        <div class="preset-item-detail">${this.escapeHtml(maskedKey)}</div>
                    </div>
                    <div class="preset-item-actions">
                        <button class="preset-item-btn preset-edit-btn" data-action="edit" data-id="${preset.id}" title="编辑">
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M11.5 2.5l2 2L5 13H3v-2l8.5-8.5z"/>
                            </svg>
                        </button>
                        <button class="preset-item-btn preset-delete-btn" data-action="delete" data-id="${preset.id}" title="删除">
                            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M4 4l8 8M12 4l-8 8"/>
                            </svg>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    },
    
    // HTML转义
    escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;')
                  .replace(/</g, '&lt;')
                  .replace(/>/g, '&gt;')
                  .replace(/"/g, '&quot;')
                  .replace(/'/g, '&#039;');
    },
    
    // 绑定事件
    bindEvents() {
        // 预设下拉框切换
        const presetSelect = document.getElementById('api-preset-select');
        if (presetSelect) {
            presetSelect.addEventListener('change', (e) => {
                const presetId = e.target.value;
                if (presetId) {
                    this.switchPreset(presetId);
                    // 切换后重置下拉框显示
                    setTimeout(() => {
                        presetSelect.value = '';
                    }, 100);
                }
            });
        }
        
        // 保存为预设按钮
        const saveAsPresetBtn = document.getElementById('save-as-preset-btn');
        if (saveAsPresetBtn) {
            saveAsPresetBtn.addEventListener('click', () => {
                this.saveCurrentAsPreset();
            });
        }
        
        // 管理预设按钮
        const manageBtn = document.getElementById('manage-presets-btn');
        if (manageBtn) {
            manageBtn.addEventListener('click', () => {
                this.renderPresetList();
                document.getElementById('preset-manage-modal').style.display = 'flex';
                vibrate();
            });
        }
        
        // 关闭管理弹窗
        const closeManageBtn = document.getElementById('close-preset-modal');
        if (closeManageBtn) {
            closeManageBtn.addEventListener('click', () => {
                document.getElementById('preset-manage-modal').style.display = 'none';
                vibrate();
            });
        }
        
        // 预设列表点击事件（编辑/删除）
        const presetList = document.getElementById('preset-list');
        if (presetList) {
            presetList.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-action]');
                if (!btn) return;
                
                const action = btn.dataset.action;
                const presetId = btn.dataset.id;
                
                if (action === 'edit') {
                    this.openEditPreset(presetId);
                } else if (action === 'delete') {
                    this.deletePreset(presetId);
                }
            });
        }
        
        // 关闭编辑弹窗
        const closeEditBtn = document.getElementById('close-preset-edit-modal');
        if (closeEditBtn) {
            closeEditBtn.addEventListener('click', () => {
                document.getElementById('preset-edit-modal').style.display = 'none';
                this.editingPresetId = null;
                vibrate();
            });
        }
        
        // 取消编辑
        const cancelEditBtn = document.getElementById('cancel-preset-edit');
        if (cancelEditBtn) {
            cancelEditBtn.addEventListener('click', () => {
                document.getElementById('preset-edit-modal').style.display = 'none';
                this.editingPresetId = null;
                vibrate();
            });
        }
        
        // 保存编辑
        const saveEditBtn = document.getElementById('save-preset-edit');
        if (saveEditBtn) {
            saveEditBtn.addEventListener('click', () => {
                this.saveEditedPreset();
            });
        }
        
        // 点击弹窗背景关闭
        document.getElementById('preset-manage-modal')?.addEventListener('click', (e) => {
            if (e.target.classList.contains('preset-modal-overlay')) {
                e.target.style.display = 'none';
                vibrate();
            }
        });
        
        document.getElementById('preset-edit-modal')?.addEventListener('click', (e) => {
            if (e.target.classList.contains('preset-modal-overlay')) {
                e.target.style.display = 'none';
                this.editingPresetId = null;
                vibrate();
            }
        });
    }
};

// 初始化API预设管理器
ApiPresetManager.init();

// ===== CSS美化管理系统 =====
const CSSManager = {
    schemes: [],
    currentScheme: 'default',
    customStyleElement: null,

    async init() {
        await this.loadSchemes();
        this.createStyleElement();
        this.applyCurrentScheme();
        this.bindEvents();
        this.renderSchemesList();
        this.startStyleGuard();
    },

    async loadSchemes() {
        const record = await AppDB.appSettings.get('css-schemes');
        if (record) {
            this.schemes = record.value;
        } else {
            this.schemes = [{
                id: 'default',
                name: '默认方案',
                css: '',
                isDefault: true
            }];
        }
        const currentRecord = await AppDB.appSettings.get('current-css-scheme');
        this.currentScheme = currentRecord?.value || 'default';
    },

    async saveSchemes() {
        await AppDB.appSettings.put({ key: 'css-schemes', value: this.schemes });
    },

    createStyleElement() {
        this.customStyleElement = document.createElement('style');
        this.customStyleElement.id = 'custom-css-styles';
        document.head.appendChild(this.customStyleElement);
    },

    applyCurrentScheme() {
        const scheme = this.schemes.find(s => s.id === this.currentScheme);
        if (scheme && this.customStyleElement) {
            this.customStyleElement.textContent = scheme.css || '';
            // 【关键修复】移到 head 末尾，确保最高 cascade 优先级（同特异性时胜出后续动态注入的样式）
            document.head.appendChild(this.customStyleElement);
        }
    },

    // 【关键修复】监视 head 内新注入的 style/link，自动把用户 CSS 拉回末尾，防御后续动态注入压制
    startStyleGuard() {
        if (this._styleGuardObserver) return;
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                for (const node of m.addedNodes) {
                    if (!node || node.nodeType !== 1) continue;
                    if ((node.tagName === 'STYLE' || node.tagName === 'LINK') && node !== this.customStyleElement) {
                        if (this.customStyleElement && this.customStyleElement.parentNode === document.head) {
                            document.head.appendChild(this.customStyleElement);
                        }
                        return;
                    }
                }
            }
        });
        observer.observe(document.head, { childList: true });
        this._styleGuardObserver = observer;
    },

    renderSchemesList() {
        const list = document.getElementById('css-schemes-list');
        if (!list) return;

        list.innerHTML = this.schemes.map(scheme => `
            <div class="css-scheme-card ${scheme.id === this.currentScheme ? 'active' : ''}" data-scheme="${scheme.id}">
                <div class="scheme-info">
                    <span class="scheme-name">${scheme.name}</span>
                    <span class="scheme-status">${scheme.id === this.currentScheme ? '当前使用' : ''}</span>
                </div>
                <button class="scheme-edit-btn" data-action="edit" data-scheme="${scheme.id}">编辑</button>
            </div>
        `).join('');

        // 绑定卡片点击事件
        list.querySelectorAll('.css-scheme-card').forEach(card => {
            card.addEventListener('click', (e) => {
                if (!e.target.classList.contains('scheme-edit-btn')) {
                    const schemeId = card.dataset.scheme;
                    this.switchScheme(schemeId);
                }
            });
        });

        // 绑定编辑按钮
        list.querySelectorAll('.scheme-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const schemeId = btn.dataset.scheme;
                this.openEditor(schemeId);
            });
        });
    },

    async switchScheme(schemeId) {
        this.currentScheme = schemeId;
        await AppDB.appSettings.put({ key: 'current-css-scheme', value: schemeId });
        this.applyCurrentScheme();
        this.renderSchemesList();
    },

    openEditor(schemeId = null) {
        const modal = document.getElementById('css-editor-modal');
        const nameInput = document.getElementById('css-scheme-name');
        const codeEditor = document.getElementById('css-code-editor');
        const deleteBtn = document.getElementById('delete-scheme-btn');
        const title = document.getElementById('css-editor-title');

        if (schemeId) {
            const scheme = this.schemes.find(s => s.id === schemeId);
            if (scheme) {
                nameInput.value = scheme.name;
                codeEditor.value = scheme.css || '';
                nameInput.dataset.schemeId = scheme.id;
                title.textContent = '编辑CSS方案';
                deleteBtn.style.display = scheme.isDefault ? 'none' : 'block';
            }
        } else {
            nameInput.value = '';
            codeEditor.value = '';
            delete nameInput.dataset.schemeId;
            title.textContent = '创建CSS方案';
            deleteBtn.style.display = 'none';
        }

        modal.classList.add('show');
        
        // 强制设置 modal-content 的样式，防止弹窗透明或消失
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
    },

    closeEditor() {
        const modal = document.getElementById('css-editor-modal');
        modal.classList.remove('show');
    },

    async saveScheme() {
        const nameInput = document.getElementById('css-scheme-name');
        const codeEditor = document.getElementById('css-code-editor');
        const name = nameInput.value.trim();
        const css = codeEditor.value;

        if (!name) {
            alert('请输入方案名称');
            return;
        }

        const schemeId = nameInput.dataset.schemeId;
        
        if (schemeId) {
            // 编辑现有方案
            const scheme = this.schemes.find(s => s.id === schemeId);
            if (scheme) {
                scheme.name = name;
                scheme.css = css;
            }
        } else {
            // 创建新方案
            const newScheme = {
                id: 'custom-' + Date.now(),
                name: name,
                css: css,
                isDefault: false
            };
            this.schemes.push(newScheme);
            this.currentScheme = newScheme.id;
            await AppDB.appSettings.put({ key: 'current-css-scheme', value: newScheme.id });
        }

        await this.saveSchemes();
        this.applyCurrentScheme();
        this.renderSchemesList();
        this.closeEditor();
    },

    async deleteScheme() {
        const nameInput = document.getElementById('css-scheme-name');
        const schemeId = nameInput.dataset.schemeId;
        
        if (!schemeId) return;

        const scheme = this.schemes.find(s => s.id === schemeId);
        if (scheme && scheme.isDefault) {
            alert('默认方案不能删除');
            return;
        }

        if (!confirm('确定要删除此方案吗？')) return;

        this.schemes = this.schemes.filter(s => s.id !== schemeId);
        
        if (this.currentScheme === schemeId) {
            this.currentScheme = 'default';
            await AppDB.appSettings.put({ key: 'current-css-scheme', value: 'default' });
        }

        await this.saveSchemes();
        this.applyCurrentScheme();
        this.renderSchemesList();
        this.closeEditor();
    },

    exportScheme() {
        const nameInput = document.getElementById('css-scheme-name');
        const codeEditor = document.getElementById('css-code-editor');
        const schemeId = nameInput.dataset.schemeId;
        
        let scheme;
        if (schemeId) {
            scheme = this.schemes.find(s => s.id === schemeId);
        } else {
            scheme = {
                name: nameInput.value.trim() || '未命名方案',
                css: codeEditor.value
            };
        }

        const exportData = {
            name: scheme.name,
            css: scheme.css,
            exportDate: new Date().toISOString()
        };

        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const fileName = `css-scheme-${scheme.name}.json`;
        
        // 使用兼容性下载方法
        if (navigator.msSaveBlob) {
            navigator.msSaveBlob(blob, fileName);
            return;
        }
        
        const a = document.createElement('a');
        const supportsDownload = 'download' in a;
        const url = URL.createObjectURL(blob);
        
        if (supportsDownload) {
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } else {
            // 不支持download的浏览器
            const content = JSON.stringify(exportData, null, 2);
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(content).then(() => {
                    URL.revokeObjectURL(url);
                    alert('数据已复制到剪贴板！请粘贴到文本编辑器保存为：' + fileName);
                }).catch(() => {
                    window.open(url, '_blank');
                    alert('请手动复制内容并保存为：' + fileName);
                    setTimeout(() => URL.revokeObjectURL(url), 60000);
                });
            } else {
                window.open(url, '_blank');
                alert('请手动复制内容并保存为：' + fileName);
                setTimeout(() => URL.revokeObjectURL(url), 60000);
            }
        }
    },

    importScheme(file) {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = JSON.parse(e.target.result);
                const newScheme = {
                    id: 'imported-' + Date.now(),
                    name: data.name || '导入的方案',
                    css: data.css || '',
                    isDefault: false
                };
                
                this.schemes.push(newScheme);
                this.currentScheme = newScheme.id;
                await AppDB.appSettings.put({ key: 'current-css-scheme', value: newScheme.id });
                
                await this.saveSchemes();
                this.applyCurrentScheme();
                this.renderSchemesList();
                
                alert('方案导入成功！');
            } catch (error) {
                alert('导入失败：文件格式错误');
                console.error('导入错误:', error);
            }
        };
        reader.readAsText(file);
    },

    bindEvents() {
        // 创建新方案按钮
        const createBtn = document.getElementById('create-scheme-btn');
        if (createBtn) {
            createBtn.addEventListener('click', () => this.openEditor());
        }

        // 导入按钮
        const importBtn = document.getElementById('import-scheme-btn');
        const importInput = document.getElementById('css-import-input');
        if (importBtn && importInput) {
            importBtn.addEventListener('click', () => importInput.click());
            importInput.addEventListener('change', (e) => {
                if (e.target.files.length > 0) {
                    this.importScheme(e.target.files[0]);
                    e.target.value = '';
                }
            });
        }

        // 保存按钮
        const saveBtn = document.getElementById('save-scheme-btn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => this.saveScheme());
        }

        // 删除按钮
        const deleteBtn = document.getElementById('delete-scheme-btn');
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => this.deleteScheme());
        }

        // 导出按钮
        const exportBtn = document.getElementById('export-scheme-btn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => this.exportScheme());
        }

        // 取消按钮
        const modal = document.getElementById('css-editor-modal');
        if (modal) {
            const cancelBtn = modal.querySelector('.css-cancel-btn');
            const closeBtn = modal.querySelector('.modal-close');
            const overlay = modal.querySelector('.modal-overlay');
            const modalContent = modal.querySelector('.modal-content');
            
            if (cancelBtn) cancelBtn.addEventListener('click', () => this.closeEditor());
            if (closeBtn) closeBtn.addEventListener('click', () => this.closeEditor());
            
            // 点击modal容器或overlay关闭
            modal.addEventListener('click', (e) => {
                if (e.target === modal || e.target === overlay) {
                    this.closeEditor();
                }
            });
            
            // 防止modal-content的点击事件冒泡
            if (modalContent) {
                modalContent.addEventListener('click', (e) => {
                    e.stopPropagation();
                });
            }
        }
    }
};

// CSSManager.init() 已移至 DOMContentLoaded 中统一初始化

// ===== 手机外框控制 =====
const PhoneFrameManager = {
    // 固定参考尺寸（基于用户最满意的数据）
    REF_WIDTH: 390,
    REF_HEIGHT: 726,
    
    async init() {
        await this.loadFrameState();
        this.bindEvents();
        // 初始化时计算缩放
        setTimeout(() => this.updateScale(), 100);
    },

    async loadFrameState() {
        const record = await AppDB.appSettings.get('phone-frame-enabled');
        let frameEnabled = record?.value;
        const toggle = document.getElementById('phone-frame-toggle');
        const phone = document.querySelector('.phone-frame');
        
        // 检测是否在 APK 环境或移动端设备
        const isNativeApp = typeof NativeApp !== 'undefined' && NativeApp.isNative;
        const isMobileDevice = window.innerWidth <= 500 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
        
        // 如果没有设置过且是手机/App，默认关闭外框（全屏模式）
        if (frameEnabled === undefined && (isNativeApp || isMobileDevice)) {
            frameEnabled = false;
            // 保存设置
            await AppDB.appSettings.put({ key: 'phone-frame-enabled', value: false });
        }
        
        if (frameEnabled === 'false' || frameEnabled === false) {
            if (toggle) toggle.checked = false;
            if (phone) phone.classList.add('frameless');
            document.body.classList.remove('keep-frame');
            document.body.classList.add('fullscreen-mode');
        } else {
            if (toggle) toggle.checked = true;
            if (phone) phone.classList.remove('frameless');
            document.body.classList.add('keep-frame');
            document.body.classList.remove('fullscreen-mode');
        }
        
        // 加载状态栏隐藏状态
        await this.loadStatusBarState();
    },

    async loadStatusBarState() {
        const record = await AppDB.appSettings.get('status-bar-hidden');
        const statusBarHidden = record?.value;
        const toggle = document.getElementById('status-bar-toggle');
        const statusBar = document.querySelector('.status-bar');
        
        if (statusBarHidden === 'true' || statusBarHidden === true) {
            if (toggle) toggle.checked = true;
            if (statusBar) statusBar.classList.add('hidden');
        } else {
            if (toggle) toggle.checked = false;
            if (statusBar) statusBar.classList.remove('hidden');
        }
    },

    async toggleStatusBar(hidden) {
        const statusBar = document.querySelector('.status-bar');
        
        if (hidden) {
            if (statusBar) statusBar.classList.add('hidden');
            await AppDB.appSettings.put({ key: 'status-bar-hidden', value: true });
        } else {
            if (statusBar) statusBar.classList.remove('hidden');
            await AppDB.appSettings.put({ key: 'status-bar-hidden', value: false });
        }
    },

    async toggleFrame(enabled) {
        const phone = document.querySelector('.phone-frame');
        
        if (enabled) {
            if (phone) phone.classList.remove('frameless');
            document.body.classList.add('keep-frame');
            document.body.classList.remove('fullscreen-mode');
            await AppDB.appSettings.put({ key: 'phone-frame-enabled', value: true });
        } else {
            if (phone) phone.classList.add('frameless');
            document.body.classList.remove('keep-frame');
            document.body.classList.add('fullscreen-mode');
            await AppDB.appSettings.put({ key: 'phone-frame-enabled', value: false });
        }
        // 切换后重新计算缩放
        this.updateScale();
    },

    // 统一缩放逻辑：整个手机等比缩放并居中
    updateScale() {
        const phone = document.querySelector('.phone-frame');
        if (!phone) return;

        // 全屏模式（frameless）：由 CSS 控制铺满，不需要缩放
        if (phone.classList.contains('frameless')) {
            phone.style.position = '';
            phone.style.top = '';
            phone.style.left = '';
            phone.style.transform = '';
            phone.style.transformOrigin = '';
            document.body.classList.add('mobile-adapted');
            return;
        }

        const vw = window.innerWidth;
        const vh = window.innerHeight;

        // 计算缩放比例（留5%边距）
        const scaleX = (vw * 0.95) / this.REF_WIDTH;
        const scaleY = (vh * 0.95) / this.REF_HEIGHT;
        const scale = Math.min(scaleX, scaleY);

        // 限制：不超过1（电脑端不放大）
        const finalScale = Math.min(scale, 1);

        if (finalScale < 1) {
            // 小屏：使用 fixed 定位 + transform 精确居中
            phone.style.position = 'fixed';
            phone.style.top = '50%';
            phone.style.left = '50%';
            phone.style.transform = `translate(-50%, -50%) scale(${finalScale})`;
            phone.style.transformOrigin = 'center center';
            document.body.classList.add('mobile-adapted');
        } else {
            // 大屏：恢复默认，依赖 flex 居中
            phone.style.position = '';
            phone.style.top = '';
            phone.style.left = '';
            phone.style.transform = '';
            phone.style.transformOrigin = '';
            document.body.classList.remove('mobile-adapted');
        }
    },

    bindEvents() {
        const toggle = document.getElementById('phone-frame-toggle');
        if (toggle) {
            toggle.addEventListener('change', (e) => {
                this.toggleFrame(e.target.checked);
            });
        }

        // 状态栏隐藏开关
        const statusBarToggle = document.getElementById('status-bar-toggle');
        if (statusBarToggle) {
            statusBarToggle.addEventListener('change', (e) => {
                this.toggleStatusBar(e.target.checked);
            });
        }

        // 键盘遮挡修复开关
        const keyboardFixToggle = document.getElementById('keyboard-fix-toggle');
        if (keyboardFixToggle) {
            // 初始化时异步加载状态
            (async () => {
                const record = await AppDB.appSettings.get('keyboard-overlap-fix');
                const enabled = record?.value === true;
                keyboardFixToggle.checked = enabled;
                // 设置全局变量缓存（供 wechat.js 同步读取）
                window.keyboardFixEnabled = enabled;
            })();
            
            keyboardFixToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                // 更新全局变量缓存（立即生效）
                window.keyboardFixEnabled = enabled;
                // 保存到 IndexedDB
                await AppDB.appSettings.put({ key: 'keyboard-overlap-fix', value: enabled });
                vibrate();
            });
        }

        // 底部遮挡修复开关
        const bottomSafeFixToggle = document.getElementById('bottom-safe-fix-toggle');
        if (bottomSafeFixToggle) {
            // 初始化时异步加载状态
            (async () => {
                const record = await AppDB.appSettings.get('bottom-safe-fix');
                const enabled = record?.value === true;
                bottomSafeFixToggle.checked = enabled;
                // 应用修复样式
                if (enabled) {
                    document.body.classList.add('bottom-safe-fix');
                }
            })();
            
            bottomSafeFixToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                // 立即应用/移除修复样式
                if (enabled) {
                    document.body.classList.add('bottom-safe-fix');
                } else {
                    document.body.classList.remove('bottom-safe-fix');
                }
                // 保存到 IndexedDB
                await AppDB.appSettings.put({ key: 'bottom-safe-fix', value: enabled });
                vibrate();
            });
        }

        // 顶部遮挡修复开关（灵动岛/刘海适配）
        const topSafeFixToggle = document.getElementById('top-safe-fix-toggle');
        if (topSafeFixToggle) {
            (async () => {
                const record = await AppDB.appSettings.get('top-safe-fix');
                const enabled = record?.value === true;
                topSafeFixToggle.checked = enabled;
                if (enabled) {
                    document.body.classList.add('top-safe-fix');
                }
            })();

            topSafeFixToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                if (enabled) {
                    document.body.classList.add('top-safe-fix');
                } else {
                    document.body.classList.remove('top-safe-fix');
                }
                await AppDB.appSettings.put({ key: 'top-safe-fix', value: enabled });
                vibrate();
            });
        }

        // 底部按钮修复开关（聊天输入栏按钮消失修复）
        const bottomToolbarFixToggle = document.getElementById('bottom-toolbar-fix-toggle');
        if (bottomToolbarFixToggle) {
            (async () => {
                const record = await AppDB.appSettings.get('bottom-toolbar-fix');
                const enabled = record?.value === true;
                bottomToolbarFixToggle.checked = enabled;
                if (enabled) {
                    document.body.classList.add('bottom-toolbar-fix');
                }
            })();

            bottomToolbarFixToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                if (enabled) {
                    document.body.classList.add('bottom-toolbar-fix');
                } else {
                    document.body.classList.remove('bottom-toolbar-fix');
                }
                await AppDB.appSettings.put({ key: 'bottom-toolbar-fix', value: enabled });
                vibrate();
            });
        }

        // 震动反馈开关
        const vibrationToggle = document.getElementById('vibration-toggle');
        if (vibrationToggle) {
            // 初始化时异步加载状态
            (async () => {
                const record = await AppDB.appSettings.get('vibration-enabled');
                // 默认开启（首次加载或无记录时）
                const enabled = record?.value !== false;
                vibrationToggle.checked = enabled;
                // 设置全局变量缓存（供 vibrate() 同步读取）
                window._vibrationDisabled = !enabled;
            })();

            vibrationToggle.addEventListener('change', async (e) => {
                const enabled = e.target.checked;
                // 立即更新全局变量
                window._vibrationDisabled = !enabled;
                // 保存到 IndexedDB
                await AppDB.appSettings.put({ key: 'vibration-enabled', value: enabled });
                // 反馈：刚开启则震动确认；刚关闭则 vibrate() 内部已被守卫拦截
                vibrate();
            });
        }

        // 窗口变化时重新计算缩放
        let resizeTimer;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => this.updateScale(), 100);
        });

        // 方向变化时重新计算缩放
        window.addEventListener('orientationchange', () => {
            setTimeout(() => this.updateScale(), 200);
        });
    }
};

// 初始化手机外框管理器
PhoneFrameManager.init();

// 天气设置管理器
const WeatherSettingsManager = {
    // 气候类型映射表：将预设代码转换为AI可理解的完整描述
    climateDescMap: {
        'tropical-rainforest': '热带雨林气候,终年高温多雨,平均气温25-28°C,降水量极大',
        'tropical-monsoon': '热带季风气候,全年高温,明显的旱季和雨季,雨季降水集中',
        'tropical-savanna': '热带草原气候,终年高温,干季湿季分明,年降水量适中',
        'tropical-desert': '热带沙漠气候,终年炎热干燥,降水稀少,昼夜温差大',
        'subtropical-monsoon': '亚热带季风气候,夏季高温多雨(25-30°C),冬季温和少雨(5-15°C),四季分明',
        'mediterranean': '地中海气候,夏季炎热干燥(20-30°C),冬季温和多雨(5-15°C)',
        'temperate-oceanic': '温带海洋性气候,全年温和湿润,冬暖夏凉,降水均匀分布',
        'temperate-continental': '温带大陆性气候,冬季寒冷(-20~-5°C),夏季炎热(20-30°C),降水集中夏季',
        'temperate-monsoon': '温带季风气候,夏季高温多雨(20-28°C),冬季寒冷干燥(-10~5°C),四季分明',
        'subarctic': '亚寒带针叶林气候,冬季漫长严寒(-30~-10°C),夏季短暂凉爽(10-20°C),降水较少',
        'tundra': '苔原气候,全年严寒,最暖月不超过10°C,降水稀少多为降雪',
        'ice-cap': '冰原气候,终年冰雪覆盖,气温常年在0°C以下,降水极少',
        'highland': '高原山地气候,气温随海拔垂直变化明显,昼夜温差大,降水随地形变化'
    },

    init() {
        this.loadSettings();
        this.bindEvents();
    },

    async loadSettings() {
        // 加载城市名
        const cityRecord = await AppDB.appSettings.get('weather-city-name');
        const cityName = cityRecord?.value || '---';
        const cityInput = document.getElementById('city-name-input');
        if (cityInput) {
            cityInput.value = cityName;
        }

        // 加载虚拟城市名
        const virtualCityRecord = await AppDB.appSettings.get('weather-virtual-city');
        const virtualCity = virtualCityRecord?.value || '';
        const virtualCityInput = document.getElementById('virtual-city-input');
        if (virtualCityInput) {
            virtualCityInput.value = virtualCity;
        }

        // 加载气候类型
        const usePresetRecord = await AppDB.appSettings.get('weather-use-preset');
        const usePreset = usePresetRecord?.value !== false;
        const presetCheckbox = document.getElementById('use-preset-climate');
        if (presetCheckbox) {
            presetCheckbox.checked = usePreset;
        }

        const climateTypeRecord = await AppDB.appSettings.get('weather-climate-type');
        const climateType = climateTypeRecord?.value || '';
        const climateSelect = document.getElementById('climate-type-select');
        if (climateSelect) {
            climateSelect.value = climateType;
        }

        // 加载自定义四季特点
        const unifiedClimateRecord = await AppDB.appSettings.get('weather-unified-climate');
        const unifiedClimate = unifiedClimateRecord?.value || '';
        const unifiedTextarea = document.getElementById('unified-climate');
        if (unifiedTextarea) {
            unifiedTextarea.value = unifiedClimate;
        }

        // 加载动态天气开关（默认开启）
        const dynamicRecord = await AppDB.appSettings.get('weather-dynamic-enabled');
        const dynamicWeatherEnabled = dynamicRecord?.value !== false;
        const dynamicToggle = document.getElementById('dynamic-weather-toggle');
        if (dynamicToggle) {
            dynamicToggle.checked = dynamicWeatherEnabled;
        }

        // 加载真实天气开关（默认关闭）
        const realWeatherRecord = await AppDB.appSettings.get('weather-real-enabled');
        const realWeatherEnabled = realWeatherRecord?.value === true;
        const realWeatherToggle = document.getElementById('real-weather-toggle');
        if (realWeatherToggle) {
            realWeatherToggle.checked = realWeatherEnabled;
        }

        // 加载API服务商
        const providerRecord = await AppDB.appSettings.get('weather-api-provider');
        const provider = providerRecord?.value || 'wttr';
        const providerSelect = document.getElementById('weather-api-provider');
        if (providerSelect) {
            providerSelect.value = provider;
        }

        // 加载天气API Key
        const weatherApiKeyRecord = await AppDB.appSettings.get('weather-api-key');
        const weatherApiKey = weatherApiKeyRecord?.value || '';
        const weatherApiKeyInput = document.getElementById('weather-api-key-input');
        if (weatherApiKeyInput) {
            weatherApiKeyInput.value = weatherApiKey;
        }

        // 加载天气API Host（和风天气专用）
        const weatherApiHostRecord = await AppDB.appSettings.get('weather-api-host');
        const weatherApiHost = weatherApiHostRecord?.value || '';
        const weatherApiHostInput = document.getElementById('weather-api-host-input');
        if (weatherApiHostInput) {
            weatherApiHostInput.value = weatherApiHost;
        }

        // 更新显示
        this.toggleClimateSection(usePreset);
        this.toggleWeatherMode(realWeatherEnabled);
        this.toggleApiKeySection(provider);
    },

    bindEvents() {
        // 天气设置按钮点击 - 打开子页面
        const openSettingsBtn = document.getElementById('open-weather-settings');
        if (openSettingsBtn) {
            openSettingsBtn.addEventListener('click', () => {
                vibrate();
                this.openSettings();
            });
        }
        
        // 关闭设置按钮 - 返回主页
        const closeSettingsBtn = document.getElementById('close-weather-settings');
        if (closeSettingsBtn) {
            closeSettingsBtn.addEventListener('click', () => {
                vibrate();
                this.closeSettings();
            });
        }

        // 预设气候开关
        const presetCheckbox = document.getElementById('use-preset-climate');
        if (presetCheckbox) {
            presetCheckbox.addEventListener('change', (e) => {
                this.toggleClimateSection(e.target.checked);
            });
        }

        // 城市名输入框 - 阻止回车键默认行为
        const cityInput = document.getElementById('city-name-input');
        if (cityInput) {
            cityInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();  // 阻止回车键触发任何默认行为
                    cityInput.blur();    // 移除焦点，避免焦点移动到保存按钮
                    console.log('[天气] 阻止了回车键的默认行为');
                }
            });
        }

        // 真实天气开关
        const realWeatherToggle = document.getElementById('real-weather-toggle');
        if (realWeatherToggle) {
            realWeatherToggle.addEventListener('change', (e) => {
                this.toggleWeatherMode(e.target.checked);
            });
        }

        // API服务商切换
        const providerSelect = document.getElementById('weather-api-provider');
        if (providerSelect) {
            providerSelect.addEventListener('change', (e) => {
                this.toggleApiKeySection(e.target.value);
            });
        }

        // 天气API Key输入框 - 阻止回车键默认行为
        const weatherApiKeyInput = document.getElementById('weather-api-key-input');
        if (weatherApiKeyInput) {
            weatherApiKeyInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    weatherApiKeyInput.blur();
                }
            });
        }

        // 保存按钮（使用ID选择器避免与设置app的按钮冲突）
        const saveBtn = document.getElementById('save-weather-settings');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                console.log('[天气调试] 保存按钮被点击');
                this.saveSettings();
            });
        }

        // 刷新按钮
        const refreshBtn = document.getElementById('refresh-weather-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                this.refreshWeather();
            });
        }

        // 动态天气开关
        const dynamicToggle = document.getElementById('dynamic-weather-toggle');
        if (dynamicToggle) {
            dynamicToggle.addEventListener('change', async (e) => {
                await AppDB.appSettings.put({ key: 'weather-dynamic-enabled', value: e.target.checked });
                if (window.DynamicWeatherManager) {
                    if (e.target.checked) {
                        window.DynamicWeatherManager.updateWeatherEffect();
                    } else {
                        window.DynamicWeatherManager.stopWeatherEffect();
                    }
                }
            });
            
            // 初始化开关状态
            (async () => {
                const dynamicRecord = await AppDB.appSettings.get('weather-dynamic-enabled');
                if (dynamicRecord !== undefined) {
                    dynamicToggle.checked = dynamicRecord?.value !== false;
                }
            })();
        }
    },

    // 刷新天气
    async refreshWeather() {
        const refreshBtn = document.getElementById('refresh-weather-btn');
        if (refreshBtn) {
            // 添加旋转动画
            refreshBtn.style.transform = 'rotate(360deg)';
            refreshBtn.style.pointerEvents = 'none';
            
            setTimeout(() => {
                refreshBtn.style.transform = '';
                refreshBtn.style.pointerEvents = '';
            }, 600);
        }
        
        // 检查当前模式
        const realWeatherRecord = await AppDB.appSettings.get('weather-real-enabled');
        const isRealWeather = realWeatherRecord?.value === true;
        
        if (isRealWeather) {
            // 显示刷新按钮加载状态
            const refreshBtn = document.getElementById('refresh-weather-btn');
            const originalRefreshText = refreshBtn ? refreshBtn.textContent : '';
            if (refreshBtn) {
                refreshBtn.textContent = '获取中...';
                refreshBtn.disabled = true;
                refreshBtn.style.opacity = '0.6';
            }
            try {
                const cityRecord = await AppDB.appSettings.get('weather-city-name');
                const city = cityRecord?.value;
                if (!city) {
                    alert('请先在天气设置中填写城市名称');
                    if (refreshBtn) {
                        refreshBtn.textContent = originalRefreshText;
                        refreshBtn.disabled = false;
                        refreshBtn.style.opacity = '';
                    }
                    return;
                }
                const providerRecord = await AppDB.appSettings.get('weather-api-provider');
                const provider = providerRecord?.value || 'wttr';
                const keyRecord = await AppDB.appSettings.get('weather-api-key');
                const apiKey = keyRecord?.value || '';
                const hostRecord = await AppDB.appSettings.get('weather-api-host');
                const apiHost = hostRecord?.value || '';
                
                await RealWeatherAPI.fetchAndRender(city, provider, apiKey, true, apiHost);
            } catch (error) {
                console.error('[天气] 真实天气刷新失败:', error);
                alert('刷新失败: ' + error.message);
            }
            if (refreshBtn) {
                refreshBtn.textContent = originalRefreshText;
                refreshBtn.disabled = false;
                refreshBtn.style.opacity = '';
            }
            return;
        }
        
        // 虚拟天气模式刷新 — 原有逻辑
        const usePresetRecord = await AppDB.appSettings.get('weather-use-preset');
        const usePreset = usePresetRecord?.value !== false;
        let climateDesc = '';
        
        if (usePreset) {
            const climateTypeRecord = await AppDB.appSettings.get('weather-climate-type');
            climateDesc = climateTypeRecord?.value || '';
        } else {
            const unifiedRecord = await AppDB.appSettings.get('weather-unified-climate');
            climateDesc = unifiedRecord?.value || '';
        }
        
        // 检查数据有效性：气候是生成依据（必填）
        if (!climateDesc) {
            console.warn('[天气] 气候未配置，跳过刷新');
            alert('请先在天气设置中配置气候类型');
            return;
        }
        
        // 如果是预设气候，转换为人类可读描述
        let finalClimateDesc = climateDesc;
        if (usePreset && this.climateDescMap[climateDesc]) {
            finalClimateDesc = this.climateDescMap[climateDesc];
            console.log('[天气] 预设气候转换:', climateDesc, '→', finalClimateDesc);
        }
        
        // 调用 AI 重新生成天气（只传递气候描述）
        await this.generateWeatherForecastWithAI(finalClimateDesc);
    },

    openSettings() {
        // 切换到设置子页面
        const mainView = document.querySelector('.weather-main-view');
        const settingsView = document.querySelector('.weather-settings-view');
        
        if (mainView && settingsView) {
            mainView.classList.add('slide-left');
            settingsView.classList.add('active');
        }
        
        // 推入导航历史
        NavigationManager.push('weather-settings');
    },
    
    closeSettings() {
        // 返回主页
        const mainView = document.querySelector('.weather-main-view');
        const settingsView = document.querySelector('.weather-settings-view');
        
        if (mainView && settingsView) {
            mainView.classList.remove('slide-left');
            settingsView.classList.remove('active');
        }
        
        // 从导航历史中移除设置页
        if (NavigationManager.current() === 'weather-settings') {
            NavigationManager.pop();
        }
    },

    // 切换天气模式（真实/虚拟）的UI联动
    toggleWeatherMode(isReal) {
        const apiSection = document.getElementById('weather-api-section');
        const climateSection = document.getElementById('climate-section');
        const saveHint = document.getElementById('save-settings-hint');
        
        if (isReal) {
            // 真实天气模式：显示API配置，隐藏气候模拟
            if (apiSection) apiSection.style.display = '';
            if (climateSection) climateSection.style.display = 'none';
            if (saveHint) saveHint.textContent = '保存后将获取该城市的真实天气数据';
        } else {
            // 虚拟天气模式：隐藏API配置，显示气候模拟
            if (apiSection) apiSection.style.display = 'none';
            if (climateSection) climateSection.style.display = '';
            if (saveHint) saveHint.textContent = '设置保存后将用于模拟天气数据，让天气显示更符合您的地区气候特点';
        }
    },

    // 切换API Key/Host输入框显隐
    toggleApiKeySection(provider) {
        const keySection = document.getElementById('weather-api-key-section');
        const hostSection = document.getElementById('weather-api-host-section');
        if (keySection) {
            // wttr.in不需要Key，其他需要
            keySection.style.display = provider === 'wttr' ? 'none' : '';
        }
        if (hostSection) {
            // 只有和风天气需要API Host
            hostSection.style.display = provider === 'qweather' ? '' : 'none';
        }
    },

    toggleClimateSection(usePreset) {
        const presetSection = document.getElementById('preset-climate-section');
        const customSection = document.getElementById('custom-climate-section');
        
        if (presetSection && customSection) {
            if (usePreset) {
                presetSection.style.display = 'flex';
                customSection.style.display = 'none';
            } else {
                presetSection.style.display = 'none';
                customSection.style.display = 'block';
            }
        }
    },

    async saveSettings() {
        // 保存城市名
        const cityInput = document.getElementById('city-name-input');
        const cityName = cityInput ? cityInput.value.trim() : '---';
        await AppDB.appSettings.put({ key: 'weather-city-name', value: cityName || '---' });
        
        // 保存虚拟城市名
        const virtualCityInput = document.getElementById('virtual-city-input');
        const virtualCity = virtualCityInput ? virtualCityInput.value.trim() : '';
        await AppDB.appSettings.put({ key: 'weather-virtual-city', value: virtualCity });

        // 保存到全局城市信息（供 AI 读取）—— 虚拟城市名优先
        const cityForAI = virtualCity || cityName || '---';
        await AppDB.appSettings.put({ key: 'my_city', value: cityForAI });

        // 更新天气页面的城市显示（显示真实城市名）
        const locationElement = document.querySelector('.weather-location');
        if (locationElement) {
            const locationIcon = locationElement.querySelector('.location-icon');
            locationElement.innerHTML = '';
            if (locationIcon) {
                locationElement.appendChild(locationIcon.cloneNode(true));
            }
            locationElement.appendChild(document.createTextNode(' ' + (cityName || '---')));
        }

        // 更新虚拟城市标签
        const virtualLabel = document.getElementById('weather-virtual-city-label');
        if (virtualLabel) {
            if (virtualCity) {
                virtualLabel.textContent = '虚拟城市名：' + virtualCity;
                virtualLabel.style.display = '';
            } else {
                virtualLabel.style.display = 'none';
            }
        }

        // 保存真实天气开关
        const realWeatherToggle = document.getElementById('real-weather-toggle');
        const isRealWeather = realWeatherToggle ? realWeatherToggle.checked : false;
        await AppDB.appSettings.put({ key: 'weather-real-enabled', value: isRealWeather });

        // 保存API配置
        const providerSelect = document.getElementById('weather-api-provider');
        const provider = providerSelect ? providerSelect.value : 'wttr';
        await AppDB.appSettings.put({ key: 'weather-api-provider', value: provider });

        const weatherApiKeyInput = document.getElementById('weather-api-key-input');
        const weatherApiKey = weatherApiKeyInput ? weatherApiKeyInput.value.trim() : '';
        await AppDB.appSettings.put({ key: 'weather-api-key', value: weatherApiKey });

        // 保存API Host（和风天气专用）
        const weatherApiHostInput = document.getElementById('weather-api-host-input');
        const weatherApiHost = weatherApiHostInput ? weatherApiHostInput.value.trim() : '';
        await AppDB.appSettings.put({ key: 'weather-api-host', value: weatherApiHost });

        // 保存动态天气开关
        const dynamicToggle = document.getElementById('dynamic-weather-toggle');
        if (dynamicToggle) {
            await AppDB.appSettings.put({ key: 'weather-dynamic-enabled', value: dynamicToggle.checked });
            if (window.DynamicWeatherManager) {
                window.DynamicWeatherManager.updateWeatherEffect();
            }
        }

        // 根据模式分支处理
        if (isRealWeather) {
            // === 真实天气模式 ===
            if (!cityName || cityName === '---') {
                alert('真实天气模式需要填写城市名称');
                return;
            }
            // 显示加载状态
            const saveBtn = document.getElementById('save-weather-settings');
            const originalBtnText = saveBtn ? saveBtn.textContent : '';
            if (saveBtn) {
                saveBtn.textContent = '正在获取天气...';
                saveBtn.disabled = true;
                saveBtn.style.opacity = '0.6';
            }
            try {
                await RealWeatherAPI.fetchAndRender(cityName, provider, weatherApiKey, false, weatherApiHost);
            } catch (error) {
                console.error('[天气] 真实天气获取失败:', error);
                alert('获取真实天气失败: ' + error.message);
                if (saveBtn) {
                    saveBtn.textContent = originalBtnText;
                    saveBtn.disabled = false;
                    saveBtn.style.opacity = '';
                }
                return;
            }
            if (saveBtn) {
                saveBtn.textContent = originalBtnText;
                saveBtn.disabled = false;
                saveBtn.style.opacity = '';
            }
        } else {
            // === 虚拟天气模式（原有逻辑） ===
            // 保存气候设置
            const presetCheckbox = document.getElementById('use-preset-climate');
            const usePreset = presetCheckbox ? presetCheckbox.checked : true;
            await AppDB.appSettings.put({ key: 'weather-use-preset', value: usePreset });

            let climateDesc = '';
            if (usePreset) {
                const climateSelect = document.getElementById('climate-type-select');
                const climateType = climateSelect ? climateSelect.value : '';
                await AppDB.appSettings.put({ key: 'weather-climate-type', value: climateType });
                climateDesc = climateType;
            } else {
                const unifiedTextarea = document.getElementById('unified-climate');
                const unifiedValue = unifiedTextarea ? unifiedTextarea.value.trim() : '';
                await AppDB.appSettings.put({ key: 'weather-unified-climate', value: unifiedValue });
                climateDesc = unifiedValue;
            }

            await AppDB.appSettings.put({ key: 'my_climate_desc', value: climateDesc });

            if (!climateDesc) {
                alert('请选择气候类型或填写自定义气候描述');
                return;
            }

            let finalClimateDesc = climateDesc;
            if (usePreset && this.climateDescMap[climateDesc]) {
                finalClimateDesc = this.climateDescMap[climateDesc];
            }

            await this.generateWeatherForecastWithAI(finalClimateDesc);
        }

        // 显示保存成功提示
        const saveBtn = document.getElementById('save-weather-settings');
        if (saveBtn) {
            const originalText = saveBtn.textContent;
            saveBtn.textContent = '保存成功！';
            saveBtn.style.background = '#30d158';
            saveBtn.style.color = 'white';
            saveBtn.style.borderColor = '#30d158';
            
            setTimeout(() => {
                saveBtn.textContent = originalText;
                saveBtn.style.background = '';
                saveBtn.style.color = '';
                saveBtn.style.borderColor = '';
                
                this.closeSettings();
            }, 1000);
        }
    },

    // 生成7天天气预报
    async generateWeatherForecast() {
        try {
            // 获取API设置
            const apiUrlRecord = await AppDB.appSettings.get('ai-api-url');
            const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
            const apiUrl = apiUrlRecord?.value;
            const apiKey = apiKeyRecord?.value;
            
            if (!apiUrl || !apiKey) {
        // 调试日志已移除
                return;
            }

            // 获取当前日期(使用日历APP的时间)
            const currentDate = window.CalendarManager ? window.CalendarManager.currentDate : new Date();
            
            // 获取气候设置
            const usePresetRecord = await AppDB.appSettings.get('weather-use-preset');
            const usePreset = usePresetRecord?.value !== false;
            let climateInfo = '';
            
            if (usePreset) {
                const climateTypeRecord = await AppDB.appSettings.get('weather-climate-type');
                climateInfo = `气候类型: ${climateTypeRecord?.value || ''}`;
            } else {
                const unifiedRecord = await AppDB.appSettings.get('weather-unified-climate');
                climateInfo = `气候特点: ${unifiedRecord?.value || ''}`;
            }

            // 生成7天预报数据
            const forecastData = [];
            for (let i = 0; i < 7; i++) {
                const forecastDate = new Date(currentDate);
                forecastDate.setDate(currentDate.getDate() + i);
                
                forecastData.push({
                    date: forecastDate.toISOString().split('T')[0],
                    dayOfWeek: this.getWeekDay(forecastDate)
                });
            }

            // 保存预报数据
            await AppDB.appSettings.put({ key: 'weather-forecast', value: forecastData });
            await AppDB.appSettings.put({ key: 'weather-last-update', value: Date.now() });
            
            // 更新页面显示
            if (window.WeatherForecastGenerator) {
                window.WeatherForecastGenerator.generateForecast();
            }
            
        // 调试日志已移除
        } catch (error) {
            console.error('生成天气预报失败:', error);
        }
    },

    // 获取星期几的中文
    getWeekDay(date) {
        const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        return days[date.getDay()];
    },
    
    // 获取当前季节（辅助AI生成）
    getCurrentSeason(date) {
        const month = date.getMonth() + 1;
        if (month >= 3 && month <= 5) return '春季';
        if (month >= 6 && month <= 8) return '夏季';
        if (month >= 9 && month <= 11) return '秋季';
        return '冬季';
    },

    // 解析中文日期字符串 "2025年12月20日" 为 Date 对象
    parseForecastDate(dateStr) {
        const match = dateStr.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
        if (match) {
            return new Date(parseInt(match[1]), parseInt(match[2]) - 1, parseInt(match[3]));
        }
        return null;
    },

    // 计算当前日期与天气生成日期的天数偏移
    async getDayOffset() {
        const dateRecord = await AppDB.appSettings.get('weather_forecast_date');
        if (!dateRecord?.value) return 0;
        
        const generateDate = this.parseForecastDate(dateRecord.value);
        if (!generateDate) return 0;
        
        const currentDate = window.VirtualCalendar 
            ? window.VirtualCalendar.getCurrentDate() 
            : new Date();
        
        // 只取年月日比较，去掉时分秒
        const genDay = new Date(generateDate.getFullYear(), generateDate.getMonth(), generateDate.getDate());
        const curDay = new Date(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate());
        
        const diffMs = curDay.getTime() - genDay.getTime();
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        
        return Math.max(0, diffDays);
    },

    // 显示天气数据过期提示
    showWeatherExpired() {
        const forecastList = document.getElementById('forecast-list');
        if (forecastList) {
            forecastList.innerHTML = '<div class="weather-expired-tip">天气数据已过期，请点击刷新按钮更新</div>';
        }
        const descElement = document.querySelector('.weather-desc');
        if (descElement) descElement.textContent = '数据已过期';
        const tempElement = document.querySelector('.weather-temp');
        if (tempElement) tempElement.textContent = '--°';
        // 清除天气图标
        const iconElement = document.querySelector('.weather-icon');
        if (iconElement) {
            iconElement.className = 'weather-icon';
            iconElement.textContent = '';
        }
        // 更新主屏小部件为过期状态
        const widgetWeather = document.getElementById('widget-weather');
        if (widgetWeather) widgetWeather.textContent = '--°';
    },

    // 更新主屏小部件天气
    updateHomeScreenWidget(weatherData, dayOffset = 0) {
        if (!weatherData || dayOffset >= weatherData.length) return;
        
        const widgetWeather = document.getElementById('widget-weather');
        if (widgetWeather) {
            const today = weatherData[dayOffset];
            // 格式：天气 25°/15°
            widgetWeather.textContent = `${today.weather} ${today.high}°/${today.low}°`;
        }
    },

    // 使用 AI 生成7天天气预报（纯粹基于气候特点，不考虑具体城市）
    async generateWeatherForecastWithAI(climateDesc) {
        try {
            // 获取API设置
            const apiUrlRecord = await AppDB.appSettings.get('ai-api-url');
            const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
            const modelRecord = await AppDB.appSettings.get('ai-model-name');
            const apiUrl = apiUrlRecord?.value;
            const apiKey = apiKeyRecord?.value;
            const modelName = modelRecord?.value || 'gpt-3.5-turbo';
            
            if (!apiUrl || !apiKey) {
                console.warn('[天气] 未配置 API，跳过 AI 生成');
                // 如果没有 API 配置，使用原有的简单生成逻辑
                if (window.WeatherForecastGenerator) {
                    window.WeatherForecastGenerator.generateForecast();
                }
                return;
            }

            // 获取当前日期(使用虚拟日历的时间)
            const currentDate = window.VirtualCalendar ? window.VirtualCalendar.getCurrentDate() : new Date();
            const dateStr = `${currentDate.getFullYear()}年${currentDate.getMonth()+1}月${currentDate.getDate()}日`;
            
            // 构建 AI prompt（只根据气候特点生成，不考虑具体城市）
            const prompt = `你是一个天气预报生成器。请根据以下信息生成真实合理的7天天气预报：

气候特点：${climateDesc}
起始日期：${dateStr}
当前季节：${this.getCurrentSeason(currentDate)}

要求：
1. 生成从今天开始的连续7天天气
2. 天气类型要严格符合给定的气候特点和当前季节
3. 温度范围要合理且符合气候描述（最高温在前，最低温在后）
4. 每天的数据要有自然的变化趋势，符合该气候类型的天气规律

请严格按照以下JSON格式返回，必须返回完整的7天数据：
[
  {"day": "周一", "weather": "晴天", "icon": "☼", "high": 25, "low": 15},
  {"day": "周二", "weather": "多云", "icon": "☁", "high": 23, "low": 14},
  ...
]

字段说明：
- day: 星期几
- weather: 天气描述
- icon: 天气图标
- high: 最高温
- low: 最低温

可用的天气图标选项：
☼-晴天, ☁-多云, ⛅-阴天, 🌧-小雨, 🌧🌧-中雨, 🌧🌧🌧-大雨, ⚡-雷阵雨, ❅-小雪, ❆-中雪, ❄-大雪, 🌫-雾, 😶‍🌫️-霾

重要提醒：
1. 不要使用markdown代码块标记（如\`\`\`json或\`\`\`）
2. 直接返回纯JSON数组
3. 确保返回完整的7天数据
4. 仅返回上述5个核心字段，不要返回humidity等其他字段以节省长度
5. 确保JSON格式完全正确，可以被JSON.parse()解析`;

            // 调用 AI API
            const response = await callApiViaBridge(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: modelName,
                    messages: [
                        { role: 'user', content: prompt }
                    ],
                    temperature: 0.5,
                    max_tokens: 3000
                })
            });
            
            if (!response.ok) {
                const errText = await response.text().catch(() => response.statusText);
                throw new Error(`API请求失败 (HTTP ${response.status}): ${errText}`);
            }
            
            const data = await response.json();
            const aiReply = data.choices[0].message.content.trim();
            
            // 解析 AI 返回的 JSON
            let weatherData;
            try {
                // 1. 先清理 markdown 代码块标记
                let cleanedReply = aiReply.replace(/```json\s*/g, '').replace(/```\s*$/g, '').trim();
                
                // 2. 尝试直接解析
                try {
                    weatherData = JSON.parse(cleanedReply);
                } catch (e) {
                    // 3. 如果失败，尝试提取 JSON 数组（非贪婪匹配）
                    const jsonMatch = cleanedReply.match(/\[[\s\S]*?\]/);
                    if (jsonMatch) {
                        weatherData = JSON.parse(jsonMatch[0]);
                    } else {
                        throw new Error('无法提取JSON数据');
                    }
                }
                
                // 4. 验证数据完整性
                if (!Array.isArray(weatherData)) {
                    throw new Error('返回数据不是数组格式');
                }
                // 【过期残留修复-空数组拦截】空数组若放行 → DB 被污染成 [] → 下次 loadAIForecast
                // 触发 dayOffset(0) >= weatherData.length(0) 永久 showWeatherExpired。改为 throw 走
                // catch 统一处理(alert + UI 清理),且不污染 DB。length=1~6 的部分数据仍保留原 warn 兜底
                if (weatherData.length === 0) {
                    throw new Error('返回数据为空数组');
                }
                if (weatherData.length !== 7) {
                    console.warn(`[天气] 数据不完整，只有${weatherData.length}天，需要7天`);
                }
                // 验证每天的必要字段
                const requiredFields = ['day', 'weather', 'icon', 'high', 'low'];
                for (let i = 0; i < weatherData.length; i++) {
                    const day = weatherData[i];
                    for (const field of requiredFields) {
                        if (!(field in day)) {
                            throw new Error(`第${i+1}天数据缺少字段: ${field}`);
                        }
                    }
                    
                    // 前端自动补全次要字段（防止AI生成过长被截断）
                    if (!day.humidity) day.humidity = Math.floor(Math.random() * (85 - 40) + 40); // 40-85%
                    if (!day.windSpeed) day.windSpeed = Math.floor(Math.random() * (20 - 5) + 5); // 5-20 km/h
                    if (!day.visibility) day.visibility = Math.floor(Math.random() * (30 - 8) + 8); // 8-30 km
                    if (!day.feelsLike) day.feelsLike = day.high - Math.floor(Math.random() * 3); // 比最高温低0-3度
                }
                
            } catch (parseError) {
                console.error('[天气] AI 返回格式错误:', aiReply);
                console.error('[天气] 解析错误详情:', parseError);
                throw new Error('AI 返回的天气数据格式不正确: ' + parseError.message);
            }
            
            // 清除本地生成的标记，标记为使用AI数据
            await AppDB.appSettings.delete('weather_use_local_data');
            
            // 保存天气数据（需要序列化为字符串）
            await AppDB.appSettings.put({ key: 'weather_ai_forecast', value: JSON.stringify(weatherData) });
            await AppDB.appSettings.put({ key: 'weather_forecast_date', value: dateStr });
            
            // 更新页面显示
            this.renderAIForecast(weatherData);
            
            console.log('[天气] AI 生成天气预报成功:', weatherData);
            
        } catch (error) {
            console.error('[天气] AI 生成天气预报失败:', error);
            // 失败时使用原有的简单生成逻辑
            await AppDB.appSettings.put({ key: 'weather_use_local_data', value: true });
            if (window.WeatherForecastGenerator) {
                window.WeatherForecastGenerator.generateForecast(true);
            }
            // 【过期 UI 残留修复】generateForecast 只重绘 #forecast-list,不动主区
            // .weather-desc/.weather-temp/.weather-icon/#widget-weather。如果用户点刷新前主区是
            // showWeatherExpired 设置的"数据已过期/--°",AI 失败后主区残留不消,看着像"刷新没生效"——
            // 这就是虚拟天气用户报的"刷新后还显示数据已过期"现象。这里把过期文本清成中性占位。
            const descElement = document.querySelector('.weather-desc');
            if (descElement && descElement.textContent === '数据已过期') {
                descElement.textContent = '刷新失败';
            }
            // 通知用户失败,避免反复点刷新还以为是 bug (与 refreshWeather:9410 真实天气失败 alert 同款)
            alert('天气刷新失败：' + (error.message || '未知错误') + '\n请检查 AI 配置或稍后重试。');
        }
    },
    
    // 渲染 AI 生成的天气预报
    renderAIForecast(weatherData, dayOffset = 0) {
        console.log('[天气] 开始渲染AI天气数据, dayOffset:', dayOffset, weatherData);
        const forecastList = document.getElementById('forecast-list');
        if (!forecastList) {
            console.error('[天气] 找不到 forecast-list 元素');
            return;
        }
        if (!weatherData || weatherData.length === 0) {
            console.error('[天气] weatherData 为空');
            return;
        }

        // 检查是否过期（偏移超出数据范围）
        if (dayOffset >= weatherData.length) {
            console.log('[天气] 数据已过期, dayOffset:', dayOffset, '数据长度:', weatherData.length);
            this.showWeatherExpired();
            return;
        }

        // 根据日期偏移取当天数据
        const todayData = weatherData[dayOffset];
        if (todayData) {
            console.log('[天气] 更新当天天气:', todayData);
            // 更新温度
            const tempElement = document.querySelector('.weather-temp');
            if (tempElement) {
                tempElement.textContent = `${todayData.high}°`;
            }
            
            // 更新天气描述
            const descElement = document.querySelector('.weather-desc');
            if (descElement) {
                descElement.textContent = todayData.weather;
            }
            
            // 更新天气图标
            const iconElement = document.querySelector('.weather-icon');
            if (iconElement) {
                // 清除所有图标类
                iconElement.className = 'weather-icon';
                // 根据图标类型添加对应的类
                if (todayData.icon.includes('🌧') || todayData.weather.includes('雨')) {
                    iconElement.classList.add('rain-icon-lines');
                } else {
                    iconElement.classList.add('forecast-emoji');
                    iconElement.textContent = todayData.icon;
                }
            }
            
            // 更新四大模块数据
            const detailValues = document.querySelectorAll('.detail-value');
            if (detailValues.length >= 4) {
                detailValues[0].textContent = `${todayData.humidity || 65}%`;  // 湿度
                detailValues[1].textContent = `${todayData.windSpeed || 8} km/h`;  // 风速
                detailValues[2].textContent = `${todayData.feelsLike || todayData.high}°`;  // 体感
                detailValues[3].textContent = `${todayData.visibility || 10} km`;  // 能见度
            }
            
            // 立即更新动态天气效果
            if (window.DynamicWeatherManager) {
                window.DynamicWeatherManager.updateWeatherEffect();
            }
            
            // 更新主屏小部件天气
            this.updateHomeScreenWidget(weatherData, dayOffset);
        }

        // 从偏移+1开始取剩余天数作为未来预报
        forecastList.innerHTML = '';
        const futureDays = weatherData.slice(dayOffset + 1);  // 取偏移后的剩余天
        
        futureDays.forEach(dayData => {
            const forecastItem = document.createElement('div');
            forecastItem.className = 'forecast-item';
            
            forecastItem.innerHTML = `
                <div class="forecast-day">${dayData.day}</div>
                <div class="forecast-icon forecast-emoji">${dayData.icon}</div>
                <div class="forecast-temp">${dayData.high}°/${dayData.low}°</div>
            `;
            
            forecastList.appendChild(forecastItem);
        });

        // 更新数据来源信息
        const sourceInfo = document.getElementById('weather-source-info');
        if (sourceInfo) {
            AppDB.appSettings.get('weather-real-enabled').then(realRecord => {
                if (realRecord?.value === true) {
                    Promise.all([
                        AppDB.appSettings.get('weather-api-provider'),
                        AppDB.appSettings.get('weather_real_cache_time')
                    ]).then(([providerRecord, cacheRecord]) => {
                        const providerNames = { wttr: 'wttr.in', qweather: '和风天气', owm: 'OpenWeatherMap' };
                        const name = providerNames[providerRecord?.value] || 'wttr.in';
                        const timeStr = cacheRecord?.value 
                            ? new Date(cacheRecord.value).toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit'})
                            : '';
                        sourceInfo.textContent = `数据来源：${name}${timeStr ? ' · 更新于 ' + timeStr : ''}`;
                    });
                } else {
                    sourceInfo.textContent = '数据来源：AI模拟天气';
                }
            });
        }
    }
};

// 初始化天气设置管理器
WeatherSettingsManager.init();

// 真实天气API（wttr.in 免费接口 + 随机补全后4天）
const RealWeatherAPI = {
    // wttr.in WWO Code → 中文天气映射（基于官方 constants.py 完整45条）
    weatherCodeMap: {
        '113': { text: '晴', icon: '☀' },
        '116': { text: '多云', icon: '⛅' },
        '119': { text: '阴', icon: '☁' },
        '122': { text: '阴', icon: '☁' },
        '143': { text: '雾', icon: '🌫' },
        '176': { text: '阵雨', icon: '🌦' },
        '179': { text: '雨夹雪', icon: '🌧' },
        '182': { text: '雨夹雪', icon: '🌧' },
        '185': { text: '雨夹雪', icon: '🌧' },
        '200': { text: '雷阵雨', icon: '⛈' },
        '227': { text: '小雪', icon: '🌨' },
        '230': { text: '大雪', icon: '❄' },
        '248': { text: '雾', icon: '🌫' },
        '260': { text: '雾', icon: '🌫' },
        '263': { text: '阵雨', icon: '🌦' },
        '266': { text: '小雨', icon: '🌦' },
        '281': { text: '雨夹雪', icon: '🌧' },
        '284': { text: '雨夹雪', icon: '🌧' },
        '293': { text: '小雨', icon: '🌦' },
        '296': { text: '小雨', icon: '🌦' },
        '299': { text: '中雨', icon: '🌧' },
        '302': { text: '大雨', icon: '🌧' },
        '305': { text: '中雨', icon: '🌧' },
        '308': { text: '大雨', icon: '🌧' },
        '311': { text: '雨夹雪', icon: '🌧' },
        '314': { text: '雨夹雪', icon: '🌧' },
        '317': { text: '雨夹雪', icon: '🌧' },
        '320': { text: '小雪', icon: '🌨' },
        '323': { text: '阵雪', icon: '🌨' },
        '326': { text: '阵雪', icon: '🌨' },
        '329': { text: '大雪', icon: '❄' },
        '332': { text: '大雪', icon: '❄' },
        '335': { text: '暴雪', icon: '❄' },
        '338': { text: '大雪', icon: '❄' },
        '350': { text: '冰粒', icon: '🌧' },
        '353': { text: '阵雨', icon: '🌦' },
        '356': { text: '中雨', icon: '🌧' },
        '359': { text: '大雨', icon: '🌧' },
        '362': { text: '雨夹雪', icon: '🌧' },
        '365': { text: '雨夹雪', icon: '🌧' },
        '368': { text: '阵雪', icon: '🌨' },
        '371': { text: '暴雪', icon: '❄' },
        '374': { text: '雨夹雪', icon: '🌧' },
        '377': { text: '雨夹雪', icon: '🌧' },
        '386': { text: '雷阵雨', icon: '⛈' },
        '389': { text: '雷暴', icon: '🌩' },
        '392': { text: '雷阵雪', icon: '⛈' },
        '395': { text: '暴雪', icon: '❄' }
    },

    // 和风天气图标码 → emoji 映射（官方完整55条）
    qweatherIconMap: {
        // 晴/云（白天）
        '100': { text: '晴', icon: '☀' },
        '101': { text: '多云', icon: '⛅' },
        '102': { text: '少云', icon: '⛅' },
        '103': { text: '晴间多云', icon: '⛅' },
        '104': { text: '阴', icon: '☁' },
        // 晴/云（夜间）
        '150': { text: '晴', icon: '🌙' },
        '151': { text: '多云', icon: '🌙' },
        '152': { text: '少云', icon: '🌙' },
        '153': { text: '晴间多云', icon: '🌙' },
        // 雨（白天）
        '300': { text: '阵雨', icon: '🌦' },
        '301': { text: '强阵雨', icon: '🌧' },
        '302': { text: '雷阵雨', icon: '⛈' },
        '303': { text: '强雷阵雨', icon: '⛈' },
        '304': { text: '雷阵雨伴有冰雹', icon: '⛈' },
        '305': { text: '小雨', icon: '🌦' },
        '306': { text: '中雨', icon: '🌧' },
        '307': { text: '大雨', icon: '🌧' },
        '308': { text: '极端降雨', icon: '🌧' },
        '309': { text: '毛毛雨/细雨', icon: '🌦' },
        '310': { text: '暴雨', icon: '🌧' },
        '311': { text: '大暴雨', icon: '🌧' },
        '312': { text: '特大暴雨', icon: '🌧' },
        '313': { text: '冻雨', icon: '🌧' },
        '314': { text: '小到中雨', icon: '🌦' },
        '315': { text: '中到大雨', icon: '🌧' },
        '316': { text: '大到暴雨', icon: '🌧' },
        '317': { text: '暴雨到大暴雨', icon: '🌧' },
        '318': { text: '大暴雨到特大暴雨', icon: '🌧' },
        // 雨（夜间）
        '350': { text: '阵雨', icon: '🌧' },
        '351': { text: '强阵雨', icon: '🌧' },
        '399': { text: '雨', icon: '🌧' },
        // 雪
        '400': { text: '小雪', icon: '🌨' },
        '401': { text: '中雪', icon: '🌨' },
        '402': { text: '大雪', icon: '❄' },
        '403': { text: '暴雪', icon: '❄' },
        '404': { text: '雨夹雪', icon: '🌧' },
        '405': { text: '雨雪天气', icon: '🌧' },
        '406': { text: '阵雨夹雪', icon: '🌧' },
        '407': { text: '阵雪', icon: '🌨' },
        '408': { text: '小到中雪', icon: '🌨' },
        '409': { text: '中到大雪', icon: '❄' },
        '410': { text: '大到暴雪', icon: '❄' },
        '456': { text: '阵雨夹雪', icon: '🌧' },
        '457': { text: '阵雪', icon: '🌨' },
        '499': { text: '雪', icon: '🌨' },
        // 雾/霾/沙尘
        '500': { text: '薄雾', icon: '🌫' },
        '501': { text: '雾', icon: '🌫' },
        '502': { text: '霾', icon: '🌫' },
        '503': { text: '扬沙', icon: '🌫' },
        '504': { text: '浮尘', icon: '🌫' },
        '507': { text: '沙尘暴', icon: '🌫' },
        '508': { text: '强沙尘暴', icon: '🌫' },
        '509': { text: '浓雾', icon: '🌫' },
        '510': { text: '强浓雾', icon: '🌫' },
        '511': { text: '中度霾', icon: '🌫' },
        '512': { text: '重度霾', icon: '🌫' },
        '513': { text: '严重霾', icon: '🌫' },
        '514': { text: '大雾', icon: '🌫' },
        '515': { text: '特强浓雾', icon: '🌫' },
        // 其他
        '900': { text: '热', icon: '🔥' },
        '901': { text: '冷', icon: '❄' },
        '999': { text: '未知', icon: '🌤' }
    },

    // OpenWeatherMap 条件码 → emoji 映射（官方完整49条，数字key）
    owmIconMap: {
        // 2xx 雷暴
        200: { text: '雷阵雨', icon: '⛈' },
        201: { text: '雷阵雨', icon: '⛈' },
        202: { text: '强雷暴雨', icon: '⛈' },
        210: { text: '轻雷暴', icon: '🌩' },
        211: { text: '雷暴', icon: '🌩' },
        212: { text: '强雷暴', icon: '🌩' },
        221: { text: '不规则雷暴', icon: '🌩' },
        230: { text: '雷阵雨', icon: '⛈' },
        231: { text: '雷阵雨', icon: '⛈' },
        232: { text: '强雷阵雨', icon: '⛈' },
        // 3xx 毛毛雨
        300: { text: '毛毛雨', icon: '🌦' },
        301: { text: '毛毛雨', icon: '🌦' },
        302: { text: '强毛毛雨', icon: '🌧' },
        310: { text: '小雨', icon: '🌦' },
        311: { text: '小雨', icon: '🌦' },
        312: { text: '强阵雨', icon: '🌧' },
        313: { text: '阵雨', icon: '🌧' },
        314: { text: '强阵雨', icon: '🌧' },
        321: { text: '阵雨', icon: '🌧' },
        // 5xx 雨
        500: { text: '小雨', icon: '🌦' },
        501: { text: '中雨', icon: '🌧' },
        502: { text: '大雨', icon: '🌧' },
        503: { text: '暴雨', icon: '🌧' },
        504: { text: '特大暴雨', icon: '🌧' },
        511: { text: '冻雨', icon: '❄' },
        520: { text: '阵雨', icon: '🌧' },
        521: { text: '阵雨', icon: '🌧' },
        522: { text: '强阵雨', icon: '🌧' },
        531: { text: '阵雨', icon: '🌧' },
        // 6xx 雪
        600: { text: '小雪', icon: '🌨' },
        601: { text: '雪', icon: '🌨' },
        602: { text: '大雪', icon: '❄' },
        611: { text: '雨夹雪', icon: '🌨' },
        612: { text: '阵雨夹雪', icon: '🌨' },
        613: { text: '阵雨夹雪', icon: '🌨' },
        615: { text: '雨夹雪', icon: '🌧' },
        616: { text: '雨夹雪', icon: '🌧' },
        620: { text: '阵雪', icon: '🌨' },
        621: { text: '阵雪', icon: '🌨' },
        622: { text: '大阵雪', icon: '❄' },
        // 7xx 大气
        701: { text: '薄雾', icon: '🌫' },
        711: { text: '烟', icon: '🌫' },
        721: { text: '霾', icon: '🌫' },
        731: { text: '扬沙', icon: '🌫' },
        741: { text: '雾', icon: '🌫' },
        751: { text: '沙', icon: '🌫' },
        761: { text: '浮尘', icon: '🌫' },
        762: { text: '火山灰', icon: '🌫' },
        771: { text: '飑', icon: '🌫' },
        781: { text: '龙卷风', icon: '🌪' },
        // 800 晴
        800: { text: '晴', icon: '☀' },
        // 80x 云
        801: { text: '少云', icon: '⛅' },
        802: { text: '多云', icon: '⛅' },
        803: { text: '多云', icon: '☁' },
        804: { text: '阴', icon: '☁' }
    },

    // 日期字符串 "YYYY-MM-DD" → "周X"
    getWeekDayFromDate(dateStr) {
        const d = new Date(dateStr + 'T00:00:00');
        const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        return days[d.getDay()];
    },

    // 清理城市名称（去掉常见中文后缀，提高 wttr.in 匹配率）
    cleanCityName(city) {
        return city.replace(/(市|省|区|县|自治州|自治区|特别行政区)$/g, '').trim() || city;
    },

    // 单次HTTP请求（带超时和验证）
    async _fetchUrl(url, timeoutMs = 15000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        
        try {
            const response = await fetch(url, {
                signal: controller.signal,
                headers: { 'Accept': 'application/json' }
            });
            clearTimeout(timeoutId);
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            
            const text = await response.text();
            if (text.startsWith('<!') || text.startsWith('<html')) {
                throw new Error('返回了HTML而非JSON');
            }
            
            const data = JSON.parse(text);
            // 基本结构验证
            if (!data.current_condition || !data.weather) {
                throw new Error('返回数据缺少必要字段');
            }
            return data;
        } catch (error) {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                throw new Error('请求超时');
            }
            throw error;
        }
    },

    // 从wttr.in获取天气数据（Netlify代理优先，直连回退）
    async fetchFromWttr(city) {
        const cleanCity = this.cleanCityName(city);
        const encodedCity = encodeURIComponent(cleanCity);
        
        // 按优先级排列的API源
        // 1. Netlify Functions 代理（部署后可用，服务端请求无CORS/墙问题）
        // 2. wttr.in 直连（localhost/https 环境可能可用）
        const sources = [
            {
                name: 'Netlify代理',
                url: `/.netlify/functions/weather-proxy?city=${encodedCity}`,
                timeout: 12000
            },
            {
                name: 'wttr.in 直连',
                url: `https://wttr.in/${encodedCity}?format=j1&lang=zh`,
                timeout: 15000
            }
        ];

        const errors = [];
        for (const source of sources) {
            try {
                console.log(`[真实天气] 尝试 ${source.name}: ${source.url}`);
                const data = await this._fetchUrl(source.url, source.timeout);
                console.log(`[真实天气] ${source.name} 成功!`);
                return data;
            } catch (error) {
                console.warn(`[真实天气] ${source.name} 失败:`, error.message);
                errors.push(`${source.name}: ${error.message}`);
            }
        }
        
        // 所有源都失败
        throw new Error(`所有天气数据源均不可用:\n${errors.join('\n')}`);
    },

    // 解析 wttr.in 响应为统一的7天数据格式
    parseWttrResponse(data) {
        const result = [];
        const cc = data.current_condition[0];
        const forecasts = data.weather; // 3天

        // === 第0天（今天）：从 current_condition 取实时数据 ===
        const todayWeather = this.weatherCodeMap[cc.weatherCode] || { text: '未知', icon: '🌤' };
        result.push({
            day: '今天',
            weather: todayWeather.text,
            icon: todayWeather.icon,
            high: parseInt(cc.temp_C, 10),
            low: parseInt(forecasts[0].mintempC, 10),
            humidity: parseInt(cc.humidity, 10),
            windSpeed: parseInt(cc.windspeedKmph, 10),
            feelsLike: parseInt(cc.FeelsLikeC, 10),
            visibility: parseInt(cc.visibility, 10)
        });

        // === 第1-2天：从 forecast weather[1], weather[2] 取 ===
        for (let i = 1; i < forecasts.length; i++) {
            const day = forecasts[i];
            // 取中午12点(index 4)的hourly数据，fallback到第一条
            const noon = day.hourly[4] || day.hourly[0];
            const noonWeather = this.weatherCodeMap[noon.weatherCode] || { text: '未知', icon: '🌤' };
            
            result.push({
                day: this.getWeekDayFromDate(day.date),
                weather: noonWeather.text,
                icon: noonWeather.icon,
                high: parseInt(day.maxtempC, 10),
                low: parseInt(day.mintempC, 10),
                humidity: parseInt(noon.humidity, 10),
                windSpeed: parseInt(noon.windspeedKmph, 10),
                feelsLike: parseInt(noon.FeelsLikeC, 10),
                visibility: parseInt(noon.visibility, 10)
            });
        }

        // === 第3-6天：基于第2天数据随机生成 ===
        const lastReal = result[result.length - 1];
        const lastDate = new Date(forecasts[forecasts.length - 1].date + 'T00:00:00');
        
        for (let i = 0; i < 4; i++) {
            const futureDate = new Date(lastDate);
            futureDate.setDate(lastDate.getDate() + i + 1);
            const dayName = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][futureDate.getDay()];
            
            // 温度在基准值 ±3°C 范围波动
            const highDelta = Math.floor(Math.random() * 7) - 3;
            const lowDelta = Math.floor(Math.random() * 7) - 3;
            const newHigh = lastReal.high + highDelta;
            const newLow = Math.min(lastReal.low + lowDelta, newHigh - 2);

            // 随机天气（晴/多云/阴 各25%，延续前天25%）
            const weatherPool = [
                { text: '晴', icon: '☀' },
                { text: '多云', icon: '⛅' },
                { text: '阴', icon: '☁' },
                { text: lastReal.weather, icon: lastReal.icon }
            ];
            const picked = weatherPool[Math.floor(Math.random() * weatherPool.length)];

            result.push({
                day: dayName,
                weather: picked.text,
                icon: picked.icon,
                high: newHigh,
                low: newLow,
                humidity: Math.max(20, Math.min(95, lastReal.humidity + Math.floor(Math.random() * 21) - 10)),
                windSpeed: Math.max(1, Math.min(40, lastReal.windSpeed + Math.floor(Math.random() * 11) - 5)),
                feelsLike: newHigh - Math.floor(Math.random() * 3),
                visibility: Math.max(1, Math.min(30, lastReal.visibility + Math.floor(Math.random() * 11) - 5))
            });
        }

        console.log('[真实天气] 解析完成，共', result.length, '天数据');
        return result;
    },

    // ========== 和风天气 API ==========

    // 和风天气通用请求（带超时 + 错误码解析）
    async _qweatherFetch(url, timeoutMs = 10000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            const data = await resp.json();
            if (data.code !== '200') {
                const errorMsgs = {
                    '204': '该城市无数据',
                    '400': '请求参数错误',
                    '401': 'API Key无效或已过期',
                    '402': '免费额度已用完（每天1000次）',
                    '403': '无访问权限',
                    '404': '数据不存在',
                    '429': '请求过于频繁'
                };
                throw new Error(errorMsgs[data.code] || `和风天气错误码: ${data.code}`);
            }
            return data;
        } catch (e) {
            clearTimeout(timeoutId);
            if (e.name === 'AbortError') throw new Error('和风天气请求超时');
            throw e;
        }
    },

    // 和风天气主流程：城市搜索 → 并发请求实时+预报
    async fetchFromQWeather(city, apiKey, apiHost) {
        // Step 1: 城市搜索 → location ID
        // 有 apiHost 时用统一 host，否则用旧版 geoapi 地址
        const geoBase = apiHost ? `https://${apiHost}/geo` : 'https://geoapi.qweather.com';
        const geoUrl = `${geoBase}/v2/city/lookup?location=${encodeURIComponent(city)}&key=${apiKey}&number=1`;
        console.log('[和风天气] 城市搜索:', geoUrl);
        const geoData = await this._qweatherFetch(geoUrl);

        if (!geoData.location || geoData.location.length === 0) {
            throw new Error(`未找到城市: ${city}`);
        }
        const locationId = geoData.location[0].id;
        console.log(`[和风天气] 城市 ${city} → ID ${locationId} (${geoData.location[0].name})`);

        // Step 2: 并发请求 实时天气 + 3天预报
        const weatherBase = apiHost ? `https://${apiHost}` : 'https://devapi.qweather.com';
        const [nowResp, forecastResp] = await Promise.all([
            this._qweatherFetch(`${weatherBase}/v7/weather/now?location=${locationId}&key=${apiKey}`),
            this._qweatherFetch(`${weatherBase}/v7/weather/3d?location=${locationId}&key=${apiKey}`)
        ]);

        // 返回解包后的数据，避免 data.now.now 嵌套混淆
        return { now: nowResp.now, daily: forecastResp.daily };
    },

    // 解析和风天气响应为统一的7天数据格式
    parseQWeatherResponse(data) {
        const result = [];
        const now = data.now;       // 实时天气对象（已由 fetchFromQWeather 解包）
        const days = data.daily;    // 3天预报数组（已由 fetchFromQWeather 解包）

        // === 今天：实时数据 + 预报高低温 ===
        const todayIcon = this.qweatherIconMap[now.icon] || { text: now.text || '未知', icon: '🌤' };
        result.push({
            day: '今天',
            weather: todayIcon.text,
            icon: todayIcon.icon,
            high: parseInt(days[0].tempMax, 10),
            low: parseInt(days[0].tempMin, 10),
            humidity: parseInt(now.humidity, 10),
            windSpeed: parseInt(now.windSpeed, 10),
            feelsLike: parseInt(now.feelsLike, 10),
            visibility: parseInt(now.vis, 10)
        });

        // === 第1-2天：预报数据 ===
        for (let i = 1; i < days.length; i++) {
            const d = days[i];
            const dayIcon = this.qweatherIconMap[d.iconDay] || { text: d.textDay || '未知', icon: '🌤' };
            result.push({
                day: this.getWeekDayFromDate(d.fxDate),
                weather: dayIcon.text,
                icon: dayIcon.icon,
                high: parseInt(d.tempMax, 10),
                low: parseInt(d.tempMin, 10),
                humidity: parseInt(d.humidity, 10),
                windSpeed: parseInt(d.windSpeedDay, 10),
                feelsLike: Math.round((parseInt(d.tempMax, 10) + parseInt(d.tempMin, 10)) / 2),
                visibility: parseInt(d.vis, 10)
            });
        }

        // === 第3-6天：基于最后一天随机生成 ===
        const lastReal = result[result.length - 1];
        const lastDate = new Date(days[days.length - 1].fxDate + 'T00:00:00');

        for (let i = 0; i < 4; i++) {
            const futureDate = new Date(lastDate);
            futureDate.setDate(lastDate.getDate() + i + 1);
            const dayName = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][futureDate.getDay()];

            const highDelta = Math.floor(Math.random() * 7) - 3;
            const lowDelta = Math.floor(Math.random() * 7) - 3;
            const newHigh = lastReal.high + highDelta;
            const newLow = Math.min(lastReal.low + lowDelta, newHigh - 2);

            const weatherPool = [
                { text: '晴', icon: '☀' },
                { text: '多云', icon: '⛅' },
                { text: '阴', icon: '☁' },
                { text: lastReal.weather, icon: lastReal.icon }
            ];
            const picked = weatherPool[Math.floor(Math.random() * weatherPool.length)];

            result.push({
                day: dayName,
                weather: picked.text,
                icon: picked.icon,
                high: newHigh,
                low: newLow,
                humidity: Math.max(20, Math.min(95, lastReal.humidity + Math.floor(Math.random() * 21) - 10)),
                windSpeed: Math.max(1, Math.min(40, lastReal.windSpeed + Math.floor(Math.random() * 11) - 5)),
                feelsLike: newHigh - Math.floor(Math.random() * 3),
                visibility: Math.max(1, Math.min(30, lastReal.visibility + Math.floor(Math.random() * 11) - 5))
            });
        }

        console.log('[和风天气] 解析完成，共', result.length, '天数据');
        return result;
    },

    // ========== OpenWeatherMap API ==========

    // OWM 专用请求（带超时 + 错误码解析）
    async _owmFetch(url, timeoutMs = 12000) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
            const resp = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            const data = await resp.json();
            if (data.cod && String(data.cod) !== '200') {
                const errorMsgs = {
                    '401': 'API Key无效',
                    '404': '城市未找到',
                    '429': '请求过于频繁'
                };
                throw new Error(errorMsgs[String(data.cod)] || `OpenWeatherMap错误: ${data.message || data.cod}`);
            }
            return data;
        } catch (e) {
            clearTimeout(timeoutId);
            if (e.name === 'AbortError') throw new Error('OpenWeatherMap请求超时');
            throw e;
        }
    },

    // OWM 主流程：并发请求实时天气 + 5天预报
    async fetchFromOWM(city, apiKey) {
        const cleanCity = encodeURIComponent(this.cleanCityName(city));
        const baseUrl = 'https://api.openweathermap.org/data/2.5';
        const params = `&appid=${apiKey}&units=metric&lang=zh_cn`;

        console.log('[OWM] 请求天气数据, 城市:', city);
        const [currentData, forecastData] = await Promise.all([
            this._owmFetch(`${baseUrl}/weather?q=${cleanCity}${params}`),
            this._owmFetch(`${baseUrl}/forecast?q=${cleanCity}${params}`)
        ]);

        return { current: currentData, forecast: forecastData };
    },

    // 解析 OWM 响应为统一的7天数据格式
    parseOWMResponse(data) {
        const result = [];
        const current = data.current;
        const forecastList = data.forecast.list;

        // 用 current.dt（UTC秒）推导今天日期字符串，与 forecast dt_txt（UTC）一致
        const todayStr = new Date(current.dt * 1000).toISOString().slice(0, 10);

        // 按日期分组 forecast 条目
        const dailyMap = {};
        forecastList.forEach(item => {
            const dateStr = item.dt_txt.split(' ')[0];
            if (!dailyMap[dateStr]) dailyMap[dateStr] = [];
            dailyMap[dateStr].push(item);
        });

        // === 今天：current 实时数据 + 当日 forecast 校准高低温 ===
        const condId = current.weather[0].id;
        const todayIcon = this.owmIconMap[condId] || { text: current.weather[0].description || '未知', icon: '🌤' };

        let todayHigh = current.main.temp_max;
        let todayLow = current.main.temp_min;
        // 用当天 forecast 条目的 temp 扩展高低温范围
        if (dailyMap[todayStr]) {
            dailyMap[todayStr].forEach(e => {
                if (e.main.temp > todayHigh) todayHigh = e.main.temp;
                if (e.main.temp < todayLow) todayLow = e.main.temp;
            });
        }

        result.push({
            day: '今天',
            weather: todayIcon.text,
            icon: todayIcon.icon,
            high: Math.round(todayHigh),
            low: Math.round(todayLow),
            humidity: current.main.humidity,
            windSpeed: Math.round(current.wind.speed * 3.6),     // m/s → km/h
            feelsLike: Math.round(current.main.feels_like),
            visibility: Math.round((current.visibility || 10000) / 1000)  // m → km
        });

        // === 预报天：按日期遍历（跳过今天） ===
        const sortedDates = Object.keys(dailyMap).sort();
        let lastForecastDate = todayStr;

        for (const date of sortedDates) {
            if (date === todayStr) continue;
            if (result.length >= 7) break;
            lastForecastDate = date;

            const entries = dailyMap[date];
            let high = -Infinity, low = Infinity;
            entries.forEach(e => {
                if (e.main.temp > high) high = e.main.temp;
                if (e.main.temp < low) low = e.main.temp;
            });

            // 取中午12点条目为代表，fallback到中间条目
            const noonEntry = entries.find(e => e.dt_txt.includes('12:00:00'))
                || entries[Math.floor(entries.length / 2)];

            const nCondId = noonEntry.weather[0].id;
            const nIcon = this.owmIconMap[nCondId] || { text: noonEntry.weather[0].description || '未知', icon: '🌤' };

            result.push({
                day: this.getWeekDayFromDate(date),
                weather: nIcon.text,
                icon: nIcon.icon,
                high: Math.round(high),
                low: Math.round(low),
                humidity: noonEntry.main.humidity,
                windSpeed: Math.round(noonEntry.wind.speed * 3.6),   // m/s → km/h
                feelsLike: Math.round(noonEntry.main.feels_like),
                visibility: Math.round((noonEntry.visibility || 10000) / 1000)  // m → km
            });
        }

        // === 补齐至7天：基于最后一天随机生成 ===
        if (result.length < 7) {
            const lastReal = result[result.length - 1];
            const lastDate = new Date(lastForecastDate + 'T00:00:00');
            const needed = 7 - result.length;

            for (let i = 0; i < needed; i++) {
                const futureDate = new Date(lastDate);
                futureDate.setDate(lastDate.getDate() + i + 1);
                const dayName = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][futureDate.getDay()];

                const highDelta = Math.floor(Math.random() * 7) - 3;
                const lowDelta = Math.floor(Math.random() * 7) - 3;
                const newHigh = lastReal.high + highDelta;
                const newLow = Math.min(lastReal.low + lowDelta, newHigh - 2);

                const weatherPool = [
                    { text: '晴', icon: '☀' },
                    { text: '多云', icon: '⛅' },
                    { text: '阴', icon: '☁' },
                    { text: lastReal.weather, icon: lastReal.icon }
                ];
                const picked = weatherPool[Math.floor(Math.random() * weatherPool.length)];

                result.push({
                    day: dayName,
                    weather: picked.text,
                    icon: picked.icon,
                    high: newHigh,
                    low: newLow,
                    humidity: Math.max(20, Math.min(95, lastReal.humidity + Math.floor(Math.random() * 21) - 10)),
                    windSpeed: Math.max(1, Math.min(40, lastReal.windSpeed + Math.floor(Math.random() * 11) - 5)),
                    feelsLike: newHigh - Math.floor(Math.random() * 3),
                    visibility: Math.max(1, Math.min(30, lastReal.visibility + Math.floor(Math.random() * 11) - 5))
                });
            }
        }

        console.log('[OWM] 解析完成，共', result.length, '天数据');
        return result;
    },

    // 检查缓存是否有效（1小时内）
    async isCacheValid() {
        const cacheRecord = await AppDB.appSettings.get('weather_real_cache_time');
        if (!cacheRecord?.value) return false;
        return (Date.now() - cacheRecord.value) < 3600000;
    },

    // 带缓存检查的自动加载（用于 loadAIForecast 入口）
    async loadOrRefresh() {
        if (await this.isCacheValid()) {
            console.log('[真实天气] 缓存有效，使用缓存数据');
            return true;
        }

        const cityRecord = await AppDB.appSettings.get('weather-city-name');
        const city = cityRecord?.value;
        if (!city) {
            console.log('[真实天气] 未设置城市');
            return false;
        }

        const providerRecord = await AppDB.appSettings.get('weather-api-provider');
        const provider = providerRecord?.value || 'wttr';
        const keyRecord = await AppDB.appSettings.get('weather-api-key');
        const apiKey = keyRecord?.value || '';
        const hostRecord = await AppDB.appSettings.get('weather-api-host');
        const apiHost = hostRecord?.value || '';

        try {
            await this.fetchAndRender(city, provider, apiKey, false, apiHost);
            return true;
        } catch (error) {
            console.error('[真实天气] 自动刷新失败:', error);
            return false;
        }
    },

    // 获取并渲染（保存按钮 / 刷新按钮调用）
    async fetchAndRender(city, provider, apiKey, forceRefresh = false, apiHost = '') {
        console.log('[真实天气] 开始获取, 城市:', city, '服务商:', provider);
        
        // 短期缓存保护：5分钟内同城市同服务商的数据不重复请求（除非强制刷新）
        if (!forceRefresh) {
            const cacheRecord = await AppDB.appSettings.get('weather_real_cache_time');
            const cacheMeta = await AppDB.appSettings.get('weather_real_cache_meta');
            const cachedCity = cacheMeta?.value?.city;
            const cachedProvider = cacheMeta?.value?.provider;
            if (cacheRecord?.value && (Date.now() - cacheRecord.value) < 300000
                && cachedCity === city && cachedProvider === provider) {
                console.log('[真实天气] 5分钟内已获取过（同城市同服务商），使用缓存数据');
                // 直接读取并渲染缓存数据
                const savedRecord = await AppDB.appSettings.get('weather_ai_forecast');
                if (savedRecord?.value) {
                    const weatherData = typeof savedRecord.value === 'string' 
                        ? JSON.parse(savedRecord.value) : savedRecord.value;
                    WeatherSettingsManager.renderAIForecast(weatherData, 0);
                    return;
                }
            }
        }
        
        let rawData, weatherData;
        if (provider === 'qweather' && apiKey) {
            rawData = await this.fetchFromQWeather(city, apiKey, apiHost);
            weatherData = this.parseQWeatherResponse(rawData);
        } else if (provider === 'owm' && apiKey) {
            rawData = await this.fetchFromOWM(city, apiKey);
            weatherData = this.parseOWMResponse(rawData);
        } else {
            rawData = await this.fetchFromWttr(city);
            weatherData = this.parseWttrResponse(rawData);
        }
        
        // 保存到 IndexedDB（复用 weather_ai_forecast key，所有渲染器直接兼容）
        await AppDB.appSettings.put({ 
            key: 'weather_ai_forecast', 
            value: JSON.stringify(weatherData) 
        });
        
        // 保存生成日期（中文格式，兼容 parseForecastDate / getDayOffset）
        // 【已过期 bug 修复】必须用 VirtualCalendar 与 getDayOffset (script.js:9770) 同源，否则
        // 虚拟日历快进时 currentDate(虚拟) 比保存的 now(真实) 大 >=7 天 → dayOffset >= 7 →
        // renderAIForecast 触发 showWeatherExpired。这里与 AI 生成路径 (script.js:9838) 行为对齐。
        const now = window.VirtualCalendar ? window.VirtualCalendar.getCurrentDate() : new Date();
        const dateStr = `${now.getFullYear()}年${now.getMonth()+1}月${now.getDate()}日`;
        await AppDB.appSettings.put({ key: 'weather_forecast_date', value: dateStr });
        
        // 更新缓存时间戳和元信息（城市+服务商）
        await AppDB.appSettings.put({ key: 'weather_real_cache_time', value: Date.now() });
        await AppDB.appSettings.put({ key: 'weather_real_cache_meta', value: { city, provider } });
        
        // 渲染（真实天气每次重新获取，dayOffset = 0）
        WeatherSettingsManager.renderAIForecast(weatherData, 0);
        
        console.log('[真实天气] 数据已保存并渲染');
    }
};

// 监听天气APP的显示/隐藏，控制动态天气
if (window.DynamicWeatherManager) {
    const weatherApp = document.getElementById('weather');
    if (weatherApp) {
        const observer = new MutationObserver(async () => {
            const isActive = weatherApp.classList.contains('active');
            const dynamicRecord = await AppDB.appSettings.get('weather-dynamic-enabled');
            const dynamicEnabled = dynamicRecord?.value !== false;
            
            if (!isActive && !dynamicEnabled) {
                // 退出天气APP且开关关闭时，停止动态天气
                window.DynamicWeatherManager.stopWeatherEffect();
            } else if (isActive && dynamicEnabled) {
                // 进入天气APP且开关开启时，启动动态天气
                window.DynamicWeatherManager.updateWeatherEffect();
            }
            
            // 进入天气页面时，真实天气模式自动检查是否需要刷新
            if (isActive) {
                const realRecord = await AppDB.appSettings.get('weather-real-enabled');
                if (realRecord?.value === true && !RealWeatherAPI._autoRefreshing) {
                    RealWeatherAPI._autoRefreshing = true;
                    try {
                        const refreshed = await RealWeatherAPI.loadOrRefresh();
                        if (refreshed) {
                            await WeatherForecastGenerator.loadAIForecast();
                        }
                    } catch (e) { /* 静默失败 */ }
                    RealWeatherAPI._autoRefreshing = false;
                }
            }
        });
        observer.observe(weatherApp, { attributes: true, attributeFilter: ['class'] });
    }
}

// 天气7天预报生成器
const WeatherForecastGenerator = {
    init() {
        // 只加载已有的AI数据，不自动生成
        this.loadAIForecast();
        // 移除自动生成逻辑，只能通过保存按钮或刷新按钮触发
    },
    
    // 从IndexedDB加载天气数据（兼容真实天气和虚拟天气两种模式）
    async loadAIForecast() {
        // 检查是否为真实天气模式
        const realRecord = await AppDB.appSettings.get('weather-real-enabled');
        if (realRecord?.value === true) {
            const refreshed = await RealWeatherAPI.loadOrRefresh();
            if (refreshed) {
                return true;
            }
            console.log('[天气] 真实天气刷新失败，尝试使用缓存数据');
        }
        
        const savedRecord = await AppDB.appSettings.get('weather_ai_forecast');
        if (!savedRecord?.value) {
            console.log('[天气] 没有保存的AI天气数据');
            return false;
        }
        
        try {
            const weatherData = typeof savedRecord.value === 'string' 
                ? JSON.parse(savedRecord.value) 
                : savedRecord.value;
            if (weatherData && weatherData.length > 0) {
                console.log('[天气] 加载AI天气数据:', weatherData);
                // 计算日期偏移后渲染
                const dayOffset = await WeatherSettingsManager.getDayOffset();
                console.log('[天气] 日期偏移:', dayOffset);
                WeatherSettingsManager.renderAIForecast(weatherData, dayOffset);
                console.log('[天气] AI天气数据已渲染');
                return true;
            }
        } catch (error) {
            console.error('[天气] 加载AI数据失败:', error);
        }
        return false;
    },

    // 获取星期几的中文
    getWeekDay(date) {
        const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
        return days[date.getDay()];
    },

    // 根据日期生成天气图标（使用简洁符号风格）
    getWeatherIcon(dayOffset) {
        // 真实手机天气app常见天气类型
        const weatherTypes = [
            { icon: '☼', name: '晴天', type: 'sunny' },
            { icon: '☁', name: '多云', type: 'cloudy' },
            { icon: '⛅', name: '阴天', type: 'overcast' },
            { icon: 'light-rain', name: '小雨', type: 'light-rain' },
            { icon: 'rain', name: '中雨', type: 'rain' },
            { icon: 'heavy-rain', name: '大雨', type: 'heavy-rain' },
            { icon: '⚡', name: '雷阵雨', type: 'thunderstorm' },
            { icon: 'light-snow', name: '小雪', type: 'light-snow' },
            { icon: '❆', name: '中雪', type: 'snow' },
            { icon: 'heavy-snow', name: '大雪', type: 'heavy-snow' },
            { icon: '🌫', name: '雾', type: 'fog' },
            { icon: '😶‍🌫️', name: '霾', type: 'haze' },
            { icon: '🌪', name: '沙尘', type: 'dust' },
            { icon: '✦', name: '晴朗', type: 'clear' },
        ];
        // 使用日期偏移的简单模式
        const index = Math.abs(Math.floor(Math.sin(dayOffset * 1.5) * 14)) % 14;
        return weatherTypes[index];
    },

    // 根据日期生成温度（简单模拟）
    getTemperature(dayOffset) {
        const baseHigh = 22;
        const baseLow = 12;
        // 添加一些变化
        const variation = Math.floor(Math.sin(dayOffset * 0.8) * 5);
        const high = baseHigh + variation;
        const low = baseLow + variation;
        return { high, low };
    },

    // 生成7天预报（本地静态数据）
    async generateForecast(force = false) {
        // 如果不是强制生成，且已有AI数据，则不覆盖
        const aiRecord = await AppDB.appSettings.get('weather_ai_forecast');
        if (!force && aiRecord?.value) {
            return;
        }
        
        const forecastList = document.getElementById('forecast-list');
        if (!forecastList) return;

        forecastList.innerHTML = '';
        const today = new Date();

        for (let i = 1; i <= 7; i++) {
            const forecastDate = new Date(today);
            forecastDate.setDate(today.getDate() + i);

            const weekDay = this.getWeekDay(forecastDate);
            const weatherData = this.getWeatherIcon(i);
            const temp = this.getTemperature(i);

            const forecastItem = document.createElement('div');
            forecastItem.className = 'forecast-item';
            
            // 根据天气类型决定显示方式
            if (weatherData.icon === 'light-rain' || weatherData.icon === 'rain' || weatherData.icon === 'heavy-rain') {
                // 雨天使用线条样式
                const rainClass = weatherData.icon === 'light-rain' ? 'rain-icon-small' : 
                                 weatherData.icon === 'heavy-rain' ? 'rain-icon-small heavy' : 'rain-icon-small';
                forecastItem.innerHTML = `
                    <div class="forecast-day">${weekDay}</div>
                    <div class="forecast-icon ${rainClass}"></div>
                    <div class="forecast-temp">${temp.high}°/${temp.low}°</div>
                `;
            } else if (weatherData.icon === 'light-snow' || weatherData.icon === 'heavy-snow') {
                // 小雪和大雪使用雪花符号
                const snowIcon = weatherData.icon === 'light-snow' ? '❅' : '❆';
                forecastItem.innerHTML = `
                    <div class="forecast-day">${weekDay}</div>
                    <div class="forecast-icon forecast-emoji">${snowIcon}</div>
                    <div class="forecast-temp">${temp.high}°/${temp.low}°</div>
                `;
            } else {
                // 其他天气使用符号
                forecastItem.innerHTML = `
                    <div class="forecast-day">${weekDay}</div>
                    <div class="forecast-icon forecast-emoji">${weatherData.icon}</div>
                    <div class="forecast-temp">${temp.high}°/${temp.low}°</div>
                `;
            }

            forecastList.appendChild(forecastItem);
        }
    }
};
window.WeatherForecastGenerator = WeatherForecastGenerator;

// 动态天气管理器
const DynamicWeatherManager = {
    weatherLayer: null,
    currentWeatherType: 'light-rain', // 当前天气类型
    isEnabled: true,
    raindrops: [],

    init() {
        // 调试日志已移除
        this.weatherLayer = document.getElementById('dynamic-weather-layer');
        
        if (!this.weatherLayer) {
            console.error('动态天气层未找到');
            return;
        }
        
        // 调试日志已移除
        
        // 从IndexedDB加载设置
        AppDB.appSettings.get('weather-dynamic-enabled').then(record => {
            this.isEnabled = record?.value !== false;
            // 立即更新天气效果
            this.updateWeatherEffect();
        });
    },

    // 将中文天气描述映射为动效类型
    mapWeatherToType(weatherDesc) {
        if (!weatherDesc) return 'clear';
        
        if (weatherDesc.includes('雷')) return 'storm';
        if (weatherDesc.includes('大雨') || weatherDesc.includes('暴雨')) return 'heavy-rain';
        if (weatherDesc.includes('中雨')) return 'rain';
        if (weatherDesc.includes('雨')) return 'light-rain';
        
        if (weatherDesc.includes('暴雪')) return 'blizzard';
        if (weatherDesc.includes('大雪')) return 'heavy-snow';
        if (weatherDesc.includes('中雪')) return 'snow';
        if (weatherDesc.includes('雪')) return 'light-snow';
        
        if (weatherDesc.includes('雾')) return 'fog';
        if (weatherDesc.includes('霾') || weatherDesc.includes('沙')) return 'haze';
        
        if (weatherDesc.includes('阴') || weatherDesc.includes('多云')) return 'cloudy';
        
        return 'clear';
    },

    async updateWeatherEffect() {
        if (!this.weatherLayer) return;
        
        // 检查是否启用
        const enabledRecord = await AppDB.appSettings.get('weather-dynamic-enabled');
        this.isEnabled = enabledRecord?.value !== false;
        
        // 清空现有效果
        this.clearWeatherEffect();
        
        // 如果禁用，直接返回
        if (!this.isEnabled) {
            return;
        }
        
        // 尝试从 AI 天气数据获取当前天气
        const aiDataRecord = await AppDB.appSettings.get('weather_ai_forecast');
        if (aiDataRecord?.value) {
            try {
                const aiData = typeof aiDataRecord.value === 'string'
                    ? JSON.parse(aiDataRecord.value)
                    : aiDataRecord.value;
                if (Array.isArray(aiData) && aiData.length > 0) {
                    // 根据日期偏移获取当天天气描述
                    const dayOffset = await WeatherSettingsManager.getDayOffset();
                    const todayIndex = Math.min(dayOffset, aiData.length - 1);
                    this.currentWeatherType = this.mapWeatherToType(aiData[todayIndex].weather);
                }
            } catch (e) {
                console.error('解析天气数据失败', e);
            }
        }
        
        // 根据天气类型显示对应效果
        switch (this.currentWeatherType) {
            case 'light-rain':
                this.createRainEffect('light-rain');
                break;
            case 'rain':
                this.createRainEffect('rain');
                break;
            case 'heavy-rain':
                this.createRainEffect('heavy-rain');
                break;
            case 'storm':
                this.createRainEffect('storm');
                break;
            case 'light-snow':
                this.createSnowEffect('light-snow');
                break;
            case 'snow':
                this.createSnowEffect('snow');
                break;
            case 'heavy-snow':
                this.createSnowEffect('heavy-snow');
                break;
            case 'blizzard':
                this.createSnowEffect('blizzard');
                break;
            case 'fog':
                this.createFogEffect();
                break;
            case 'haze':
                this.createHazeEffect();
                break;
            case 'clear':
            case 'cloudy':
            default:
                // 晴天和多云不显示动画
                break;
        }
    },

    clearWeatherEffect() {
        if (this.weatherLayer) {
            this.weatherLayer.innerHTML = '';
        }
        this.raindrops = [];
    },

    stopWeatherEffect() {
        // 调试日志已移除
        this.isEnabled = false;
        this.clearWeatherEffect();
    },

    createRainEffect(intensity = 'light-rain') {
        // 调试日志已移除
        
        // 根据降雨强度设置参数
        let rainCount, minDuration, maxDuration, mistCount;
        
        switch(intensity) {
            case 'light-rain': // 小雨
                rainCount = 50;
                minDuration = 3.5;
                maxDuration = 4.5;
                mistCount = 8;
                break;
            case 'rain': // 中雨
                rainCount = 80;
                minDuration = 2.5;
                maxDuration = 3.5;
                mistCount = 10;
                break;
            case 'heavy-rain': // 大雨
                rainCount = 120;
                minDuration = 1.5;
                maxDuration = 2.5;
                mistCount = 12;
                break;
            case 'storm': // 暴雨
                rainCount = 150;
                minDuration = 1;
                maxDuration = 2;
                mistCount = 15;
                break;
            default:
                rainCount = 50;
                minDuration = 3.5;
                maxDuration = 4.5;
                mistCount = 8;
        }
        
        // 创建雨滴效果
        for (let i = 0; i < rainCount; i++) {
            const raindrop = document.createElement('div');
            raindrop.className = 'raindrop';
            
            // 随机位置和延迟
            const left = Math.random() * 100;
            const top = -50 - Math.random() * 100; // 从-50px到-150px之间随机开始
            const animationDelay = Math.random() * 5;
            const animationDuration = minDuration + Math.random() * (maxDuration - minDuration);
            
            // 随机宽度，更细
            const width = 0.8 + Math.random() * 0.5; // 0.8-1.3px，更细
            
            raindrop.style.left = `${left}%`;
            raindrop.style.top = `${top}px`;
            raindrop.style.animationDelay = `${animationDelay}s`;
            raindrop.style.animationDuration = `${animationDuration}s`;
            raindrop.style.width = `${width}px`;
            
            this.weatherLayer.appendChild(raindrop);
            this.raindrops.push(raindrop);
        }
        
        // 创建水雾效果
        this.createMistEffect(mistCount);
        
        // 调试日志已移除
    },

    createMistEffect(mistCount = 10) {
        // 创建多个分散的云雾团
        
        for (let i = 0; i < mistCount; i++) {
            const mistCloud = document.createElement('div');
            mistCloud.className = 'rain-mist-cloud';
            
            // 随机位置
            const left = 10 + Math.random() * 80; // 10%-90%
            const top = 10 + Math.random() * 80;  // 10%-90%
            const size = 100 + Math.random() * 150; // 100-250px 增大尺寸
            const animationDelay = Math.random() * 8;
            const animationDuration = 6 + Math.random() * 4; // 6-10秒
            
            mistCloud.style.left = `${left}%`;
            mistCloud.style.top = `${top}%`;
            mistCloud.style.width = `${size}px`;
            mistCloud.style.height = `${size}px`;
            mistCloud.style.animationDelay = `${animationDelay}s`;
            mistCloud.style.animationDuration = `${animationDuration}s`;
            
            this.weatherLayer.appendChild(mistCloud);
        }
    },

    createSnowEffect(intensity = 'light-snow') {
        // 调试日志已移除
        
        // 根据降雪强度设置参数
        let snowCount, minDuration, maxDuration, minSize, maxSize;
        
        switch(intensity) {
            case 'light-snow': // 小雪
                snowCount = 60;
                minDuration = 10;
                maxDuration = 18;
                minSize = 8;
                maxSize = 14;
                break;
            case 'snow': // 中雪
                snowCount = 100;
                minDuration = 8;
                maxDuration = 14;
                minSize = 8;
                maxSize = 16;
                break;
            case 'heavy-snow': // 大雪
                snowCount = 150;
                minDuration = 6;
                maxDuration = 12;
                minSize = 10;
                maxSize = 18;
                break;
            case 'blizzard': // 暴雪
                snowCount = 200;
                minDuration = 4;
                maxDuration = 10;
                minSize = 10;
                maxSize = 20;
                break;
            default:
                snowCount = 60;
                minDuration = 10;
                maxDuration = 18;
                minSize = 8;
                maxSize = 14;
        }
        
        // 创建雪花效果，使用漂流瓶同款符号
        const snowflakeSymbols = ['❅', '❅', '❅', '❆', '❆', '❆', '*', '⊹']; // 主要使用❅❆，偶尔其他符号
        
        for (let i = 0; i < snowCount; i++) {
            const snowflake = document.createElement('div');
            snowflake.className = 'weather-snowflake';
            
            // 随机选择雪花符号
            snowflake.textContent = snowflakeSymbols[Math.floor(Math.random() * snowflakeSymbols.length)];
            
            const left = Math.random() * 100;
            const animationDelay = Math.random() * 15; // 延迟范围0-15秒，更分散
            const animationDuration = minDuration + Math.random() * (maxDuration - minDuration);
            const fontSize = minSize + Math.random() * (maxSize - minSize);
            
            snowflake.style.left = `${left}%`;
            snowflake.style.animationDelay = `${animationDelay}s`;
            snowflake.style.animationDuration = `${animationDuration}s`;
            snowflake.style.fontSize = `${fontSize}px`;
            
            this.weatherLayer.appendChild(snowflake);
        }
        
        // 调试日志已移除
    },

    createFogEffect() {
        // 调试日志已移除
        // 创建清透的雾团效果
        const fogCount = 20; // 20个小雾团
        
        for (let i = 0; i < fogCount; i++) {
            const fogLayer = document.createElement('div');
            fogLayer.className = 'weather-fog-layer';
            
            // 随机位置分散在整个屏幕
            const left = Math.random() * 100;
            const top = Math.random() * 100;
            const size = 80 + Math.random() * 100; // 80-180px的小团
            const animationDelay = Math.random() * 15;
            const animationDuration = 25 + Math.random() * 25; // 25-50秒
            
            fogLayer.style.left = `${left}%`;
            fogLayer.style.top = `${top}%`;
            fogLayer.style.width = `${size}px`;
            fogLayer.style.height = `${size}px`;
            fogLayer.style.animationDelay = `${animationDelay}s`;
            fogLayer.style.animationDuration = `${animationDuration}s`;
            
            this.weatherLayer.appendChild(fogLayer);
        }
        
        // 调试日志已移除
    },

    createHazeEffect() {
        // 调试日志已移除
        // 创建浓厚的霾团效果
        const hazeCount = 25; // 25个小霾团，比雾更多更浓
        
        for (let i = 0; i < hazeCount; i++) {
            const hazeLayer = document.createElement('div');
            hazeLayer.className = 'weather-haze-layer';
            
            // 随机位置分散在整个屏幕
            const left = Math.random() * 100;
            const top = Math.random() * 100;
            const size = 70 + Math.random() * 110; // 70-180px的小团
            const animationDelay = Math.random() * 12;
            const animationDuration = 20 + Math.random() * 20; // 20-40秒
            
            hazeLayer.style.left = `${left}%`;
            hazeLayer.style.top = `${top}%`;
            hazeLayer.style.width = `${size}px`;
            hazeLayer.style.height = `${size}px`;
            hazeLayer.style.animationDelay = `${animationDelay}s`;
            hazeLayer.style.animationDuration = `${animationDuration}s`;
            
            this.weatherLayer.appendChild(hazeLayer);
        }
        
        // 调试日志已移除
    },

    // 测试函数：依次展示不同降雨强度，每个持续5秒
    testRainIntensities() {
        const intensities = [
            { type: 'light-rain', name: '小雨' },
            { type: 'rain', name: '中雨' },
            { type: 'heavy-rain', name: '大雨' },
            { type: 'storm', name: '暴雨' }
        ];
        
        let currentIndex = 0;
        
        const showNext = () => {
            if (currentIndex >= intensities.length) {
        // 调试日志已移除
                return;
            }
            
            const intensity = intensities[currentIndex];
        // 调试日志已移除
            
            this.currentWeatherType = intensity.type;
            this.updateWeatherEffect();
            
            currentIndex++;
            setTimeout(showNext, 5000); // 5秒后显示下一个
        };
        
        showNext();
    },

    // 测试函数：依次展示不同降雪强度，每个持续5秒
    testSnowIntensities() {
        const intensities = [
            { type: 'light-snow', name: '小雪' },
            { type: 'snow', name: '中雪' },
            { type: 'heavy-snow', name: '大雪' },
            { type: 'blizzard', name: '暴雪' }
        ];
        
        let currentIndex = 0;
        
        const showNext = () => {
            if (currentIndex >= intensities.length) {
        // 调试日志已移除
                return;
            }
            
            const intensity = intensities[currentIndex];
        // 调试日志已移除
            
            this.currentWeatherType = intensity.type;
            this.updateWeatherEffect();
            
            currentIndex++;
            setTimeout(showNext, 5000); // 5秒后显示下一个
        };
        
        showNext();
    },

    // 测试函数：展示雾和霾效果，每个持续5秒
    testFogHaze() {
        const weathers = [
            { type: 'fog', name: '雾' },
            { type: 'haze', name: '霾' }
        ];
        
        let currentIndex = 0;
        
        const showNext = () => {
            if (currentIndex >= weathers.length) {
        // 调试日志已移除
                return;
            }
            
            const weather = weathers[currentIndex];
        // 调试日志已移除
            
            this.currentWeatherType = weather.type;
            this.updateWeatherEffect();
            
            currentIndex++;
            setTimeout(showNext, 5000); // 5秒后显示下一个
        };
        
        showNext();
    }
};

// 导出 DynamicWeatherManager 到 window
window.DynamicWeatherManager = DynamicWeatherManager;

// ===== 微信相关代码已迁移至 wechat.js =====
// ChatManager, EmojiManager, LocationManager, PaymentManager, WalletManager
// MomentsManager, CallManager, PostMomentManager, FriendRequestManager
// GroupChatManager, TagsManager, ContactsManager, ContactDetailManager, ContactMomentsManager

// ===== 遇见相关代码已迁移至 meet.js =====
// MeetManager, WorldbookManager

// 我的朋友圈管理器
const MyMomentsManager = {
    weatherState: 'light-snow',
    weatherLayer: null,

    init() {
        this.weatherLayer = document.getElementById('my-moments-weather-layer');
        this.bindEvents();
        this.bindMomentLongPress();  // 绑定长按删除事件
        this.initWeatherEffect();
        this.startTimeUpdater();  // 启动时间动态更新
    },
    
    // 启动时间动态更新
    startTimeUpdater() {
        if (this.timeUpdateInterval) {
            clearInterval(this.timeUpdateInterval);
        }
        this.timeUpdateInterval = setInterval(() => {
            const timeElements = document.querySelectorAll('#my-moments-list .moment-time[data-timestamp]');
            timeElements.forEach(el => {
                const timestamp = parseInt(el.dataset.timestamp);
                if (timestamp && window.MomentsManager) {
                    const locationText = el.textContent.includes(' · ') ? el.textContent.split(' · ')[1] : '';
                    el.textContent = MomentsManager.formatTime(timestamp) + (locationText ? ' · ' + locationText : '');
                }
            });
        }, 60000);
    },
    
    // 绑定长按删除事件（复用MomentsManager的删除逻辑）
    bindMomentLongPress() {
        const container = document.getElementById('my-moments-list');
        if (!container) return;
        
        // 检查是否已绑定过
        if (container.dataset.longpressbound === 'true') {
            return;
        }
        
        let longPressTimer = null;
        let startX = 0, startY = 0;
        
        container.addEventListener('touchstart', (e) => {
            const momentItem = e.target.closest('.moment-item');
            if (!momentItem) return;
            
            // 排除按钮和交互区域
            if (e.target.closest('.moment-action-btn, .moment-interactions')) return;
            
            const momentId = momentItem.getAttribute('data-moment-id');
            if (!momentId) return;
            
            startX = e.touches[0].clientX;
            startY = e.touches[0].clientY;
            
            longPressTimer = setTimeout(() => {
                // 复用MomentsManager的删除逻辑
                if (window.MomentsManager) {
                    MomentsManager.showDeleteConfirm(momentId);
                    vibrate();
                }
            }, 500);
        }, { passive: true });
        
        container.addEventListener('touchmove', (e) => {
            if (!longPressTimer) return;
            const moveX = Math.abs(e.touches[0].clientX - startX);
            const moveY = Math.abs(e.touches[0].clientY - startY);
            if (moveX > 10 || moveY > 10) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
            }
        }, { passive: true });
        
        container.addEventListener('touchend', () => {
            if (longPressTimer) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
            }
        }, { passive: true });
        
        container.dataset.longpressbound = 'true';
    },

    bindEvents() {
        // 返回按钮
        const backBtn = document.querySelector('#my-moments-page .back-btn');
        if (backBtn) {
            backBtn.addEventListener('click', () => {
                this.hide();
            });
        }

        // 刷新按钮
        const refreshBtn = document.getElementById('my-moments-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await this.renderMoments();
                vibrate();
            });
        }

        // 天气按钮
        const weatherBtn = document.getElementById('my-moments-weather-btn');
        if (weatherBtn) {
            weatherBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.cycleWeather();
                vibrate();
            });
        }

        // 背景图点击事件
        const coverEl = document.getElementById('my-moments-cover');
        if (coverEl) {
            coverEl.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showCoverModal();
                vibrate();
            });
        }

        // 我的朋友圈入口点击事件
        const meMomentsEntry = document.getElementById('me-moments');
        if (meMomentsEntry) {
            meMomentsEntry.addEventListener('click', () => {
                this.show();
                vibrate();
            });
        }

        // 背景图上传模态框事件
        const closeCoverModal = document.getElementById('close-my-moments-cover-modal');
        if (closeCoverModal) {
            closeCoverModal.addEventListener('click', () => {
                const modal = document.getElementById('my-moments-cover-modal');
                if (modal) modal.classList.remove('show');
            });
        }

        // 本地图片上传
        const localUpload = document.getElementById('my-cover-local-upload');
        const fileInput = document.getElementById('my-moments-cover-file-input');
        if (localUpload && fileInput) {
            localUpload.addEventListener('click', () => {
                fileInput.click();
                vibrate();
            });

            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file && file.type.startsWith('image/')) {
                    compressImageFile(file, 1200, 0.8).then(dataUrl => {
                        this.setCoverImage(dataUrl);
                        const modal = document.getElementById('my-moments-cover-modal');
                        if (modal) modal.classList.remove('show');
                    }).catch(() => {
                        const reader = new FileReader();
                        reader.onload = (event) => { this.setCoverImage(event.target.result); const modal = document.getElementById('my-moments-cover-modal'); if (modal) modal.classList.remove('show'); };
                        reader.readAsDataURL(file);
                    });
                }
            });
        }

        // 网络图片上传
        const urlUpload = document.getElementById('my-cover-url-upload');
        if (urlUpload) {
            urlUpload.addEventListener('click', () => {
                const url = prompt('请输入图片URL地址：');
                if (url && url.trim()) {
                    this.setCoverImage(url.trim());
                    const modal = document.getElementById('my-moments-cover-modal');
                    if (modal) modal.classList.remove('show');
                }
                vibrate();
            });
        }

        // 绑定朋友圈动态操作按钮事件
        this.bindActionClickEvents();
    },

    bindActionClickEvents() {
        // 使用事件委托，只绑定一次到容器上
        const container = document.getElementById('my-moments-list');
        if (!container) return;
        
        // 检查是否已绑定过（防止重复绑定）
        if (container.dataset.eventsbound === 'true') {
            return;
        }
        
        container.addEventListener('click', (e) => {
            // 操作按钮点击
            const btn = e.target.closest('.moment-action-btn');
            if (btn) {
                e.stopPropagation();
                const action = btn.getAttribute('data-action');
                const momentId = btn.getAttribute('data-moment-id');
                this.handleAction(action, momentId, btn);
                vibrate();
                return;
            }
            
            // 评论项点击（回复评论）
            const commentItem = e.target.closest('.moment-comment-item');
            if (commentItem) {
                const momentId = commentItem.getAttribute('data-moment-id');
                const replyTo = commentItem.getAttribute('data-author');
                if (momentId && replyTo) {
                    this.showCommentInput(momentId, replyTo);
                    vibrate();
                }
            }
        });

        // 评论项长按事件（弹出操作菜单：删除/回复）
        let commentLongPressTimer = null;
        let commentStartX = 0, commentStartY = 0;

        container.addEventListener('touchstart', (e) => {
            const commentItem = e.target.closest('.moment-comment-item');
            if (!commentItem) return;

            commentStartX = e.touches[0].clientX;
            commentStartY = e.touches[0].clientY;

            commentLongPressTimer = setTimeout(() => {
                const momentId = commentItem.getAttribute('data-moment-id');
                const author = commentItem.getAttribute('data-author');
                const commentIndex = parseInt(commentItem.getAttribute('data-comment-index'));
                if (momentId && !isNaN(commentIndex)) {
                    MomentsManager.showCommentActionMenu(momentId, author, commentIndex);
                    vibrate();
                }
                commentLongPressTimer = null;
            }, 500);
        }, { passive: true });

        container.addEventListener('touchmove', (e) => {
            if (!commentLongPressTimer) return;
            const moveX = Math.abs(e.touches[0].clientX - commentStartX);
            const moveY = Math.abs(e.touches[0].clientY - commentStartY);
            if (moveX > 10 || moveY > 10) {
                clearTimeout(commentLongPressTimer);
                commentLongPressTimer = null;
            }
        }, { passive: true });

        container.addEventListener('touchend', () => {
            if (commentLongPressTimer) {
                clearTimeout(commentLongPressTimer);
                commentLongPressTimer = null;
            }
        }, { passive: true });
        
        container.dataset.eventsbound = 'true';
    },

    handleAction(action, momentId, btn) {
        switch(action) {
            case 'like':
                this.toggleLike(momentId, btn);
                break;
            case 'comment':
                this.showCommentInput(momentId);
                break;
            case 'share':
                this.shareToChat(momentId);
                break;
            case 'delete':
                if (window.MomentsManager) {
                    MomentsManager.showDeleteConfirm(momentId);
                }
                break;
            case 'visibility':
                this.showVisibilitySettings(momentId);
                break;
        }
    },

    async toggleLike(momentId, btn) {
        const moments = await AppDB.moments.toArray();
        const moment = moments.find(m => m.id == momentId);
        if (!moment) return;
        
        // 初始化likes数组
        if (!moment.likes) moment.likes = [];
        
        // 获取当前用户信息
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        const myName = myPersona.wechatNickname || '我';
        
        // 切换点赞状态
        const likeIndex = moment.likes.findIndex(like => like === myName);
        if (likeIndex > -1) {
            // 取消点赞
            moment.likes.splice(likeIndex, 1);
        } else {
            // 添加点赞
            moment.likes.push(myName);
            MomentsManager.showToast(`${myName}已点赞`);
        }
        
        // 保存到 IndexedDB 并同步副本刷新显示
        await AppDB.moments.put(moment);
        await MomentsManager.syncMomentToReplicas(moment);
        await this.renderMoments();
    },

    showCommentInput(momentId, replyTo = null) {
        MomentsManager.currentMomentId = momentId;
        MomentsManager.currentReplyTo = replyTo;
        
        // 更新标题
        const title = document.getElementById('comment-modal-title');
        if (title) {
            title.textContent = replyTo ? `回复 ${replyTo}` : '评论';
        }
        
        MomentsManager.showModal('moment-comment-modal');
        // 清空输入框并聚焦
        const input = document.getElementById('comment-input');
        if (input) {
            input.value = '';
            input.placeholder = replyTo ? `回复 ${replyTo}...` : '说点什么...';
            // 延迟聚焦，等待弹窗动画完成
            setTimeout(() => {
                input.focus();
            }, 100);
        }
        
        // 重新指向当前的刷新函数
        MomentsManager.renderMomentsList = async () => await this.renderMoments();
    },

    async shareToChat(momentId) {
        MomentsManager.currentMomentId = momentId;
        
        // 获取联系人列表
        const contacts = await AppDB.contacts.toArray();
        if (contacts.length === 0) {
            MomentsManager.showToast('暂无联系人');
            return;
        }
        
        // 复用MomentsManager的转发功能
        MomentsManager.shareToChat(momentId);
    },

    showVisibilitySettings(momentId) {
        MomentsManager.currentMomentId = momentId;
        MomentsManager.showVisibilitySettings(momentId);
    },

    async show() {
        const page = document.getElementById('my-moments-page');
        const title = document.getElementById('my-moments-title');
        const avatar = document.getElementById('my-moments-avatar');
        const username = document.getElementById('my-moments-username');
        const signature = document.getElementById('my-moments-signature');

        // 获取用户信息
        const personaRecord = await AppDB.appSettings.get('my_persona');
        const persona = personaRecord?.value || {};
        const userName = persona.wechatNickname || '我';

        // 设置标题
        if (title) title.textContent = '我的朋友圈';

        // 设置头像
        if (avatar) {
            if (persona.avatar && persona.avatar.startsWith('data:image')) {
                avatar.innerHTML = `<img src="${persona.avatar}" alt="${userName}">`;
            } else if (persona.avatar && !persona.avatar.startsWith('data:image')) {
                // 如果avatar是文本（首字母）
                avatar.innerHTML = `
                    <div style="width: 100%; height: 100%; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 6px; display: flex; align-items: center; justify-content: center;">
                        <span style="color: white; font-size: 28px; font-weight: 500;">${persona.avatar}</span>
                    </div>
                `;
            } else {
                avatar.innerHTML = `<span class="avatar-icon-wechat"></span>`;
            }
        }

        // 设置昵称
        if (username) username.textContent = userName;

        // 设置签名
        if (signature) {
            signature.textContent = persona.wechatSignature || '这里是个性签名';
        }

        // 加载背景图
        this.loadCoverImage();

        // 渲染朋友圈动态
        await this.renderMoments();

        // 显示页面
        page.classList.add('active');
        
        // 添加到导航栈
        NavigationManager.push('my-moments-page');
    },

    hide() {
        const page = document.getElementById('my-moments-page');
        page.classList.remove('active');
        
        // 从导航栈中移除
        if (NavigationManager.current() === 'my-moments-page') {
            NavigationManager.pop();
        }
    },

    async renderMoments() {
        const container = document.getElementById('my-moments-list');
        if (!container) return;

        // 直接从我的朋友圈读取 (IndexedDB)
        const record = await AppDB.appSettings.get('my_moments');
        const moments = record?.value || [];
        
        // 预先获取 my_persona 中的最新头像
        let myCurrentAvatar = null;
        try {
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            const myPersona = myPersonaRecord?.value || {};
            myCurrentAvatar = myPersona.avatar;
        } catch (e) {}
        
        // 按时间排序（最新在前）
        moments.sort((a, b) => b.timestamp - a.timestamp);

        if (moments.length === 0) {
            container.innerHTML = `
                <div class="moments-empty" style="text-align: center; padding: 60px 20px; color: #999;">
                    <div style="font-size: 48px; margin-bottom: 12px; opacity: 0.3;">📝</div>
                    <p>暂无朋友圈动态</p>
                </div>
            `;
            return;
        }

        // 使用MomentsManager的渲染逻辑
        container.innerHTML = moments.map(moment => {
            let imageClass = 'multi';
            if (moment.images.length === 1) imageClass = 'single';
            else if (moment.images.length === 2) imageClass = 'double';
            
            const imagesHtml = moment.images && moment.images.length > 0 ? `
                <div class="moment-images ${imageClass}">
                    ${moment.images.map((img, index) => {
                        const imageType = moment.imageTypes && moment.imageTypes[index];
                        if (imageType === 'text') {
                            return `
                                <div class="moment-image moment-image-text" data-description="${img}" data-index="${index}" style="background: #f0f0f0; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 1px solid #e0e0e0;">
                                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#999" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                                        <circle cx="8.5" cy="8.5" r="1.5"></circle>
                                        <polyline points="21 15 16 10 5 21"></polyline>
                                        <line x1="12" y1="12" x2="16" y2="16"></line>
                                        <line x1="8" y1="16" x2="12" y2="20"></line>
                                    </svg>
                                </div>
                            `;
                        } else {
                            const imgUrl = typeof img === 'string' ? img : img.url;
                            const imgDesc = typeof img === 'object' ? img.description : '点击查看图片详情';
                            return `
                                <div class="moment-image" data-description="${imgDesc.replace(/"/g, '&quot;')}" data-index="${index}">
                                    <img src="${imgUrl}" alt="朋友圈图片">
                                </div>
                            `;
                        }
                    }).join('')}
                </div>
            ` : '';
            
            // 点赞和评论显示
            let interactionsHtml = '';
            const hasLikes = moment.likes && moment.likes.length > 0;
            const hasComments = moment.comments && moment.comments.length > 0;
            
            if (hasLikes || hasComments) {
                interactionsHtml = '<div class="moment-interactions">';
                
                if (hasLikes) {
                    interactionsHtml += `
                        <div class="moment-likes">
                            <span class="moment-likes-icon">❤</span>
                            <span class="moment-likes-list">${moment.likes.join(', ')}</span>
                        </div>
                    `;
                }
                
                if (hasComments) {
                    interactionsHtml += '<div class="moment-comments">';
                    moment.comments.forEach((comment, idx) => {
                        const replyText = comment.replyTo ? 
                            `<span class="moment-comment-author">${comment.author}</span>回复<span class="moment-comment-author">${comment.replyTo}</span>: ` :
                            `<span class="moment-comment-author">${comment.author}</span>: `;
                        interactionsHtml += `
                            <div class="moment-comment-item" data-moment-id="${moment.id}" data-author="${comment.author}" data-comment-index="${idx}">
                                ${replyText}<span class="moment-comment-content">${window.MomentsManager ? MomentsManager.convertBracketEmoji(comment.content) : comment.content}</span>
                            </div>
                        `;
                    });
                    interactionsHtml += '</div>';
                }
                
                interactionsHtml += '</div>';
            }
            
            // 使用 my_persona 中的最新头像，而不是动态存储的头像
            const currentAvatar = myCurrentAvatar || moment.avatar;
            
            const avatarHtml = currentAvatar ? 
                `<img src="${currentAvatar}" alt="${moment.username}">` :
                `<span class="avatar-icon-wechat"></span>`;
            
            return `
                <div class="moment-item" data-moment-id="${moment.id}">
                    <div class="moment-avatar">${avatarHtml}</div>
                    <div class="moment-content">
                        <div class="moment-username">${moment.username}</div>
                        <div class="moment-text">${window.MomentsManager ? MomentsManager.convertBracketEmoji(moment.text || '') : (moment.text || '')}</div>
                        ${imagesHtml}
                        <div class="moment-footer">
                            <div class="moment-time" data-timestamp="${moment.timestamp}">${window.MomentsManager ? MomentsManager.formatTime(moment.timestamp) : moment.time}${moment.location ? ' · ' + moment.location : ''}</div>
                            <div class="moment-actions">
                                <button class="moment-action-btn" data-action="like" data-moment-id="${moment.id}">
                                    <span class="icon-like"></span>
                                </button>
                                <button class="moment-action-btn" data-action="comment" data-moment-id="${moment.id}">
                                    <span class="icon-comment"></span>
                                </button>
                                <button class="moment-action-btn" data-action="share" data-moment-id="${moment.id}">
                                    <span class="icon-share"></span>
                                </button>
                                <button class="moment-action-btn" data-action="delete" data-moment-id="${moment.id}">
                                    <span class="icon-delete"></span>
                                </button>
                            </div>
                        </div>
                        ${interactionsHtml}
                    </div>
                </div>
            `;
        }).join('');

        // 绑定图片点击事件
        this.bindImageClickEvents();
    },

    bindImageClickEvents() {
        const images = document.querySelectorAll('#my-moments-list .moment-image, #my-moments-list .moment-image-text');
        images.forEach(img => {
            img.addEventListener('click', function(e) {
                e.stopPropagation();
                const description = this.dataset.description;
                if (description && description !== 'null' && description !== 'undefined') {
                    if (window.MomentsManager && typeof MomentsManager.showImageDescription === 'function') {
                        MomentsManager.showImageDescription(description);
                    }
                }
                vibrate();
            });
        });
    },

    initWeatherEffect() {
        if (!this.weatherLayer) return;
        this.weatherLayer.className = 'moments-weather-layer';
        this.weatherLayer.classList.add('weather-light-snow');
    },

    cycleWeather() {
        if (!this.weatherLayer) return;

        const states = ['light-snow', 'snow', 'heavy-snow', 'off'];
        const currentIndex = states.indexOf(this.weatherState);
        const nextIndex = (currentIndex + 1) % states.length;
        this.weatherState = states[nextIndex];

        this.weatherLayer.className = 'moments-weather-layer';
        
        if (this.weatherState !== 'off') {
            this.weatherLayer.classList.add(`weather-${this.weatherState}`);
        }

        const weatherBtn = document.getElementById('my-moments-weather-btn');
        if (weatherBtn) {
            const icons = {
                'light-snow': '❆',
                'snow': '❄',
                'heavy-snow': '⛄',
                'off': '☀'
            };
            const icon = weatherBtn.querySelector('.weather-icon');
            if (icon) icon.textContent = icons[this.weatherState];
        }
    },

    showCoverModal() {
        const modal = document.getElementById('my-moments-cover-modal');
        if (modal) {
            modal.classList.add('show');
            
            // 强制设置 modal-content 的样式以修复透明度问题
            const modalContent = modal.querySelector('.modal-content');
            if (modalContent) {
                modalContent.style.opacity = '1';
                modalContent.style.transform = 'translateY(0)';
            }
        }
    },

    async setCoverImage(url) {
        const coverEl = document.getElementById('my-moments-cover');
        if (coverEl) {
            coverEl.style.backgroundImage = `url(${url})`;
            coverEl.style.backgroundSize = 'cover';
            coverEl.style.backgroundPosition = 'center';
            // 隐藏中间的相机图标
            const iconEl = coverEl.querySelector('.moments-cover-icon');
            if (iconEl) iconEl.style.display = 'none';
        }

        // 保存到用户个人信息
        const personaRecord = await AppDB.appSettings.get('my_persona');
        const persona = personaRecord?.value || {};
        persona.momentsCover = url;
        await AppDB.appSettings.put({ key: 'my_persona', value: persona });
    },

    async loadCoverImage() {
        const personaRecord = await AppDB.appSettings.get('my_persona');
        const persona = personaRecord?.value || {};
        const coverEl = document.getElementById('my-moments-cover');
        
        if (coverEl && persona.momentsCover) {
            coverEl.style.backgroundImage = `url(${persona.momentsCover})`;
            coverEl.style.backgroundSize = 'cover';
            coverEl.style.backgroundPosition = 'center';
            // 隐藏中间的相机图标
            const iconEl = coverEl.querySelector('.moments-cover-icon');
            if (iconEl) iconEl.style.display = 'none';
        }
    }
};

window.MyMomentsManager = MyMomentsManager;

// 手机外框开关控制（保持外框仅由用户切换）
(function() {
    async function applyPhoneFrameState(enabled) {
        const body = document.body;
        const phoneFrame = document.querySelector('.phone-frame');
        if (enabled) {
            body.classList.add('keep-frame');
            // 确保移除任何强制全屏类
            if (phoneFrame) phoneFrame.classList.remove('force-fullscreen');
        } else {
            body.classList.remove('keep-frame');
        }
        try {
            await AppDB.appSettings.put({ key: 'phone_frame_enabled', value: enabled ? '1' : '0' });
        } catch (e) {}
    }

    document.addEventListener('DOMContentLoaded', async function() {
        const toggle = document.getElementById('phone-frame-toggle');
        let saved = null;
        try { 
            const record = await AppDB.appSettings.get('phone_frame_enabled');
            saved = record?.value;
        } catch (e) { saved = null; }
        const initial = saved === null ? (toggle ? toggle.checked : true) : (saved === '1');
        // Apply initial state
        await applyPhoneFrameState(initial);
        if (toggle) {
            toggle.checked = initial;
            toggle.addEventListener('change', async function() {
                await applyPhoneFrameState(this.checked);
            });
        }
        // Optional: if orientation changes, do not auto-toggle frame; only respect user setting
        window.addEventListener('orientationchange', async function() {
            // re-apply saved state to override media queries
            let s = null;
            try { 
                const record = await AppDB.appSettings.get('phone_frame_enabled');
                s = record?.value;
            } catch (e) { s = null; }
            const enabled = s === null ? (toggle ? toggle.checked : true) : (s === '1');
            await applyPhoneFrameState(enabled);
        });
    });
})();

// ========== 消息通知管理器 ==========
const NotificationManager = {
    notificationEl: null,
    hideTimer: null,
    currentContactId: null,
    _webNotificationPermission: 'default',
    
    init() {
        this.notificationEl = document.getElementById('message-notification');
        this.bindEvents();
        this.initSystemNotification();
        this._listenSWMessages();
    },
    
    // 监听 Service Worker 消息（通知点击跳转）
    _listenSWMessages() {
        if (navigator.serviceWorker) {
            navigator.serviceWorker.addEventListener('message', (event) => {
                if (event.data?.type === 'NOTIFICATION_CLICK' && event.data.contactId) {
                    if (typeof ChatManager !== 'undefined') {
                        ChatManager.openChat(String(event.data.contactId));
                    }
                }
            });
        }
    },
    
    // 初始化系统通知
    async initSystemNotification() {
        // APK 端：通过 NativeApp 桥接
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            console.log('[通知] 系统通知初始化完成（通过 NativeApp 桥接）');
            return;
        }

        // Web 端：检查 Notification API 可用性
        if (typeof Notification === 'undefined') {
            console.log('[通知] 当前浏览器不支持 Notification API');
            return;
        }

        this._webNotificationPermission = Notification.permission;
        if (this._webNotificationPermission === 'granted') {
            console.log('[通知] Web 通知权限已授予');
            return;
        }
        if (this._webNotificationPermission === 'denied') {
            console.log('[通知] Web 通知权限已被拒绝');
            return;
        }

        // 权限为 default：iOS 走显式引导对话框（避免与 silence audio 抢 user activation），
        // 安卓/桌面浏览器保留原 click handler 自动请求行为
        const isIOS = !!(window.iOSPWA?.isIOS) ||
                      (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream);
        if (isIOS) {
            setTimeout(() => this._showIOSPermissionPrompt(), 2000);
            console.log('[通知][iOS] 将在 2 秒后弹出权限引导对话框');
            return;
        }

        const handler = async () => {
            try {
                const result = await Notification.requestPermission();
                this._webNotificationPermission = result;
                console.log('[通知] Web 通知权限请求结果:', result);
            } catch (e) {
                console.warn('[通知] 请求通知权限失败:', e);
            }
            document.removeEventListener('click', handler);
            document.removeEventListener('touchstart', handler);
        };
        document.addEventListener('click', handler);
        document.addEventListener('touchstart', handler);
        console.log('[通知] 等待用户交互以请求 Web 通知权限');
    },
    
    // iOS PWA 通知权限引导对话框（仅 iOS、permission 为 default 时弹）
    // 必须在按钮 click 同步栈内调 requestPermission，避免被 silence audio 抢占 user activation
    _showIOSPermissionPrompt() {
        try {
            if (localStorage.getItem('ios_notif_prompt_shown') === '1') return;
        } catch (_) {}
        if (typeof Notification === 'undefined' || Notification.permission !== 'default') return;

        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;';
        overlay.innerHTML =
            '<div style="background:#fff;border-radius:14px;padding:20px 18px;max-width:280px;text-align:center;font-family:system-ui,-apple-system,sans-serif;">' +
                '<h3 style="margin:0 0 10px;font-size:17px;color:#000;">开启系统通知</h3>' +
                '<p style="margin:0 0 16px;font-size:14px;color:#666;line-height:1.5;">iOS 需要您手动允许通知权限，<br>否则后台收到消息时不会弹窗提醒。</p>' +
                '<div style="display:flex;gap:10px;">' +
                    '<button type="button" class="ios-notif-cancel" style="flex:1;padding:10px;border:none;border-radius:8px;background:#eee;color:#333;font-size:15px;-webkit-appearance:none;appearance:none;">暂不</button>' +
                    '<button type="button" class="ios-notif-allow" style="flex:1;padding:10px;border:none;border-radius:8px;background:#007aff;color:#fff;font-size:15px;-webkit-appearance:none;appearance:none;">开启</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(overlay);

        const close = () => { try { overlay.remove(); } catch (_) {} };
        const remember = () => {
            try { localStorage.setItem('ios_notif_prompt_shown', '1'); } catch (_) {}
        };

        overlay.querySelector('.ios-notif-allow').addEventListener('click', async () => {
            try {
                const result = await Notification.requestPermission();
                this._webNotificationPermission = result;
                console.log('[通知][iOS] 权限请求结果:', result);
                // 仅在用户做了明确选择（granted/denied）时标记不再弹；
                // 若仍是 default（用户在 iOS 弹窗上取消），保留下次重弹机会
                if (result !== 'default') remember();
            } catch (e) {
                console.warn('[通知][iOS] 请求权限失败:', e);
            }
            close();
        });

        overlay.querySelector('.ios-notif-cancel').addEventListener('click', () => {
            remember();
            close();
        });
    },

    // 发送系统通知栏消息
    async showSystemNotification(contactId, senderName, messageText) {
        // APK 端
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            try {
                NativeApp.showNotification(senderName, this.truncateText(messageText, 50), JSON.stringify({ contactId: String(contactId) }));
                console.log('[通知] 系统通知已发送:', senderName);
            } catch (e) {
                console.warn('[通知] 系统通知发送失败', e);
            }
            return;
        }
        // Web 端
        this.showWebNotification(contactId, senderName, messageText);
    },
    
    // Web 端系统原生通知
    showWebNotification(contactId, senderName, messageText) {
        try {
            if (typeof Notification === 'undefined') return;
            if (Notification.permission !== 'granted') return;

            const title = senderName || '新消息';
            // iOS 对 renotify 不可靠（同 tag 后续消息不再弹横幅，只更新内容）
            // iOS 走唯一 tag 让每条消息独立弹；安卓 renotify 工作正常，保留合并 tag 避免通知洪流
            const isIOS = !!(window.iOSPWA?.isIOS) ||
                          (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream);
            const options = {
                body: this.truncateText(messageText, 100),
                icon: 'icons/icon-192.png',
                tag: isIOS ? ('chat-' + contactId + '-' + Date.now()) : ('chat-' + contactId),
                renotify: true,
                data: { contactId: String(contactId) },
            };

            // Android PWA 必须通过 Service Worker 发送通知
            if (navigator.serviceWorker && navigator.serviceWorker.ready) {
                navigator.serviceWorker.ready.then(registration => {
                    registration.showNotification(title, options).catch(e => {
                        console.warn('[通知] SW 通知失败，尝试 fallback:', e);
                        this._fallbackNotification(title, options);
                    });
                }).catch(() => {
                    this._fallbackNotification(title, options);
                });
            } else {
                this._fallbackNotification(title, options);
            }
        } catch (e) {
            console.warn('[通知] Web 通知发送失败:', e);
        }
    },
    
    // Fallback: 直接用 new Notification (桌面浏览器)
    _fallbackNotification(title, options) {
        try {
            const notification = new Notification(title, options);
            notification.onclick = () => {
                window.focus();
                notification.close();
                const contactId = options.data?.contactId;
                if (typeof ChatManager !== 'undefined' && contactId) {
                    ChatManager.openChat(String(contactId));
                }
            };
            setTimeout(() => notification.close(), 5000);
        } catch (e) {
            console.warn('[通知] Fallback 通知也失败:', e);
        }
    },
    
    bindEvents() {
        // 点击跳转到聊天
        this.notificationEl?.addEventListener('click', () => {
            if (this.currentContactId) {
                this.hide();
                // 跳转到聊天（contactId 需要转字符串）
                if (typeof ChatManager !== 'undefined') {
                    ChatManager.openChat(String(this.currentContactId));
                }
            }
            vibrate();
        });
    },
    
    async show(contactId, senderName, senderAvatar, messageText) {
        // 判断是否应该显示
        if (!this.shouldShow(contactId)) return;
        
        this.currentContactId = contactId;
        
        // 更新内容
        const senderEl = document.getElementById('notification-sender');
        const textEl = document.getElementById('notification-text');
        const avatarEl = this.notificationEl?.querySelector('.notification-avatar img');
        
        if (senderEl) senderEl.textContent = senderName + ': ';
        if (textEl) textEl.textContent = this.truncateText(messageText, 25);
        if (avatarEl) avatarEl.src = senderAvatar || '';
        
        // 显示
        this.notificationEl?.classList.add('show');
        
        // 播放提示音
        await this.playSound(contactId);
        
        // 震动
        vibrate();
        
        // 自动隐藏
        clearTimeout(this.hideTimer);
        this.hideTimer = setTimeout(() => this.hide(), 4000);
        
        // 系统通知由 wechat.js showMessageNotification() 负责发送，此处不再重复发送
    },
    
    hide() {
        this.notificationEl?.classList.remove('show');
        clearTimeout(this.hideTimer);
    },
    
    shouldShow(contactId) {
        const chatWindow = document.getElementById('chat-window');
        // chat-window 通过 display: flex/none 控制显示
        const isInChatWindow = chatWindow && chatWindow.style.display !== 'none';
        // 使用字符串比较，避免类型不匹配问题
        const currentContactId = typeof ChatManager !== 'undefined' ? String(ChatManager.currentContactId) : null;
        const isSameContact = currentContactId === String(contactId);
        // 在当前聊天窗口且是同一联系人时不显示通知
        return !(isInChatWindow && isSameContact);
    },
    
    async playSound(contactId) {
        try {
            // 检查是否有自定义提示音
            const customSound = await this.getCustomSound(contactId);
            
            if (customSound) {
                await this.playCustomSound(customSound);
            } else {
                this.playDefaultSound();
            }
        } catch (e) {
            console.warn('播放提示音失败', e);
        }
    },
    
    async getCustomSound(contactId) {
        // 从 IndexedDB 获取
        try {
            const record = await AppDB.appSettings.get(`notification_sound_${contactId}`);
            return record?.value || null;
        } catch (e) {
            return null;
        }
    },
    
    async playCustomSound(base64Audio) {
        return new Promise((resolve, reject) => {
            const audio = new Audio(base64Audio);
            audio.volume = 0.6;
            audio.onended = resolve;
            audio.onerror = reject;
            audio.play().catch(reject);
        });
    },
    
    playDefaultSound() {
        // Web Audio API 生成提示音（模拟微信叮咚声）
        try {
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            const now = ctx.currentTime;
            
            // 第一个音（高音）
            const osc1 = ctx.createOscillator();
            const gain1 = ctx.createGain();
            osc1.connect(gain1);
            gain1.connect(ctx.destination);
            osc1.frequency.value = 880; // A5
            osc1.type = 'sine';
            gain1.gain.setValueAtTime(0.3, now);
            gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            osc1.start(now);
            osc1.stop(now + 0.15);
            
            // 第二个音（更高音）
            const osc2 = ctx.createOscillator();
            const gain2 = ctx.createGain();
            osc2.connect(gain2);
            gain2.connect(ctx.destination);
            osc2.frequency.value = 1320; // E6
            osc2.type = 'sine';
            gain2.gain.setValueAtTime(0, now);
            gain2.gain.setValueAtTime(0.3, now + 0.08);
            gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
            osc2.start(now + 0.08);
            osc2.stop(now + 0.25);
            
        } catch (e) {
            console.warn('Web Audio API 不可用', e);
        }
    },
    
    async saveCustomSound(contactId, base64Audio) {
        await AppDB.appSettings.put({ 
            key: `notification_sound_${contactId}`, 
            value: base64Audio 
        });
    },
    
    async removeCustomSound(contactId) {
        await AppDB.appSettings.delete(`notification_sound_${contactId}`);
    },
    
    truncateText(text, maxLen) {
        if (!text) return '';
        // 移除换行符
        text = text.replace(/\n/g, ' ');
        if (text.length <= maxLen) return text;
        return text.substring(0, maxLen) + '...';
    }
};

// ========== 后台保活管理器 ==========
const BackgroundManager = {
    isRunning: false,
    keepAliveInterval: null,
    silentAudioCtx: null,          // Web Audio 上下文（不连任何节点 → 不请求 AudioFocus）— 安卓 Web/PWA 路径
    silentWorker: null,            // Dedicated Worker（不受标签节流影响）— 安卓 Web/PWA 路径
    _silentKeepAliveTimer: null,
    _iosAudio: null,               // iOS PWA 抢焦点路径专用 <audio>
    _iosVisHandler: null,
    _audioActivated: false,
    _keepAliveDisabled: false,     // 用户关闭保活后置 true，阻止任何重启路径
    _silentAudioInitialized: false,
    _lifecycleBound: false,

    async init() {
        // 等待 IndexedDB 就绪（DOMContentLoaded 调用时 AppDB 可能尚未 open）
        if (typeof AppDBReady !== 'undefined') {
            try { await AppDBReady; } catch (_) {}
        }

        // 读取用户设置：默认开启；显式 false 时跳过所有保活初始化
        const rec = await AppDB.appSettings.get('background_keepalive_enabled').catch(() => null);
        const enabled = rec?.value !== false;
        this._keepAliveDisabled = !enabled;

        if (!enabled) {
            console.log('[保活] 用户已关闭后台保活，跳过所有保活初始化');
            // APK 兜底：同步 SharedPreferences 并停止可能残留的 BackgroundService / WorkManager
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative
                    && typeof NativeApp.setBackgroundKeepAlive === 'function') {
                try { NativeApp.setBackgroundKeepAlive(false); } catch (_) {}
            }
            return;
        }

        // ===== 双端通用入口（startSilentAudio 内部会按 NativeApp.isNative 自行短路）=====
        this.initSilentAudio();
        console.log('[保活] 静音音频保活已初始化（等待用户交互启动）');

        // ===== 以下为 APK 专属 =====
        if (typeof NativeApp === 'undefined' || !NativeApp.isNative) {
            return;
        }

        console.log('[后台] 初始化 APK 后台保活管理器...');

        // 监听 App 生命周期
        this.bindAppLifecycle();

        // 启动后台保活机制
        this.startKeepAlive();

        // 请求忽略电池优化
        await this.requestBatteryOptimization();

        console.log('[后台] APK 后台保活管理器初始化完成');
    },
    
    // 初始化静音音频保活（双端通用）
    initSilentAudio() {
        if (this._silentAudioInitialized) return;
        this._silentAudioInitialized = true;

        const handler = () => {
            this.startSilentAudio();
            document.removeEventListener('click', handler);
            document.removeEventListener('touchstart', handler);
        };
        document.addEventListener('click', handler);
        document.addEventListener('touchstart', handler);

        // 回前台时确保音频上下文未被浏览器挂起
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && this.silentAudioCtx) {
                if (this.silentAudioCtx.state === 'suspended') {
                    this.silentAudioCtx.resume().catch(() => {});
                }
            }
        });
    },
    
    // 启动静音音频
    // - APK：早退，由原生 BackgroundService.startSilentAudio() 接管，避免双重音频
    // - Web/PWA：仅启用"不抢音频焦点"的轻量路径
    //   原 4 路（<audio> + WebAudio→destination + MediaSession.playing + Worker）会向系统注册媒体会话，
    //   导致用户启动其它音乐 app 时与之抢焦点；且兜底定时器会反复 play() 把焦点抢回来，
    //   表现为"打开本页面后无法播放其它音乐 app"。
    //   改为：AudioContext 不连任何节点（不请求 AudioFocus）+ Worker tick（防隐藏标签节流）。
    startSilentAudio() {
        if (this._audioActivated) return;
        if (this._keepAliveDisabled) return;

        // APK 短路：原生层已通过 MediaPlayer 持有保活音频会话
        if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
            this._audioActivated = true;
            console.log('[保活] APK 模式：跳过 Web 音频，由原生层接管');
            return;
        }

        // iOS PWA 分支：AudioContext+Worker 在 iOS 后台会被完全冻结，
        // 必须实际播放 <audio> 维持后台音频会话（会与用户其它音乐 app 抢焦点）
        const isIOS = !!(window.iOSPWA?.isIOS) ||
                      (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream);
        if (isIOS) {
            this._startIOSAudioSession();
            return;
        }

        try {
            // ① WebAudio：创建 AudioContext 但不连任何节点到 destination
            //    Chrome 仅在 AudioContext 实际有帧渲染输出时才请求 AudioFocus；
            //    不连接 destination → 无渲染输出 → 不请求焦点 → 与音乐 app 完全互不干扰
            const ctx = new (window.AudioContext || window.webkitAudioContext)();
            this.silentAudioCtx = ctx;

            // ② 主线程兜底：每 20 秒确保 ctx 处于 running（visibilitychange 也会 resume，此处加保险）
            this._silentKeepAliveTimer = setInterval(() => {
                if (ctx.state === 'suspended') {
                    ctx.resume().catch(() => {});
                }
            }, 20000);

            // ③ Dedicated Worker：不受隐藏标签 setInterval 节流约束，每 5s 唤醒主线程 resume
            //    使用相对路径，兼容 file:// 直接打开 / http(s) / 子路径部署
            try {
                const worker = new Worker('./keep-alive-worker.js');
                worker.onmessage = (ev) => {
                    if (ev.data && ev.data.type === 'tick') {
                        if (ctx.state === 'suspended') {
                            ctx.resume().catch(() => {});
                        }
                    }
                };
                worker.postMessage({ type: 'start', interval: 5000 });
                this.silentWorker = worker;
            } catch (e) {
                console.warn('[保活] Worker 启动失败（非关键路径）:', e && e.message);
            }

            // 全部成功后才标记激活，避免半成品状态
            this._audioActivated = true;
            console.log('[保活] 静音音频已启动（不抢焦点：AudioContext + Worker）');
        } catch (e) {
            console.warn('[保活] 静音音频启动失败:', e);
            // 失败时尝试回滚已分配资源
            try { if (this.silentWorker) { this.silentWorker.terminate(); this.silentWorker = null; } } catch (_) {}
            try { if (this.silentAudioCtx) { this.silentAudioCtx.close(); this.silentAudioCtx = null; } } catch (_) {}
            if (this._silentKeepAliveTimer) { clearInterval(this._silentKeepAliveTimer); this._silentKeepAliveTimer = null; }
        }
    },
    
    // iOS PWA 抢焦点保活：实际播放近静音 wav 维持后台音频会话
    // - silence.wav 是 ±1 LSB 近静音，配 volume=0.01 输出 -130dBFS（听阈以下）
    // - iOS 看 audio 元素 playing 状态 + 非零帧输出来维持后台音频会话
    // - audio 元素必须加到 DOM 防止 iOS 视其为 detached 而回收/暂停
    // - 会与用户其它音乐 app 抢焦点（iOS 唯一可行的后台路径）
    // - 必须在用户交互回调中调 play()（initSilentAudio 已通过 click/touch 触发）
    _startIOSAudioSession() {
        try {
            const audio = new Audio('/silence.wav');
            audio.loop = true;
            audio.volume = 0.001;
            audio.preload = 'auto';
            audio.disableRemotePlayback = true;
            try { audio.preservesPitch = false; } catch (_) {}
            if (navigator.mediaSession) {
                try { navigator.mediaSession.metadata = null; } catch (_) {}
            }
            audio.style.display = 'none';
            document.body.appendChild(audio);

            const p = audio.play();
            if (p && p.then) {
                p.catch(e => console.warn('[保活][iOS] play 失败:', e && e.message));
            }

            // 系统因来电/其它中断暂停后，尝试自动恢复
            audio.addEventListener('pause', () => {
                if (this._audioActivated && this._iosAudio === audio) {
                    audio.play().catch(() => {});
                }
            });

            // 回前台时确保仍在播
            this._iosVisHandler = () => {
                if (document.visibilityState === 'visible' && audio.paused) {
                    audio.play().catch(() => {});
                }
            };
            document.addEventListener('visibilitychange', this._iosVisHandler);

            this._iosAudio = audio;
            this._audioActivated = true;
            console.log('[保活][iOS] 静音音频已启动（抢焦点：会打断用户其它音乐 app）');
        } catch (e) {
            console.warn('[保活][iOS] 静音音频启动失败:', e);
            this._iosAudio = null;
        }
    },

    // 停止静音音频
    stopSilentAudio() {
        try {
            if (this._silentKeepAliveTimer) {
                clearInterval(this._silentKeepAliveTimer);
                this._silentKeepAliveTimer = null;
            }
            if (this.silentWorker) {
                try { this.silentWorker.postMessage({ type: 'stop' }); } catch (_) {}
                try { this.silentWorker.terminate(); } catch (_) {}
                this.silentWorker = null;
            }
            if (this.silentAudioCtx) {
                try { this.silentAudioCtx.close(); } catch (_) {}
                this.silentAudioCtx = null;
            }
            if (this._iosVisHandler) {
                try { document.removeEventListener('visibilitychange', this._iosVisHandler); } catch (_) {}
                this._iosVisHandler = null;
            }
            if (this._iosAudio) {
                const audio = this._iosAudio;
                this._iosAudio = null;     // 先解除引用，pause handler 的 (_iosAudio === audio) 即失效
                try { audio.pause(); } catch (_) {}
                try { audio.removeAttribute('src'); audio.load(); } catch (_) {}
                try { audio.parentNode && audio.parentNode.removeChild(audio); } catch (_) {}
            }
            this._audioActivated = false;
        } catch (e) {
            console.warn('[保活] 静音音频停止失败:', e);
        }
    },
    
    // 绑定 App 生命周期事件（通过 android-bridge.js 派发的自定义事件）
    bindAppLifecycle() {
        if (this._lifecycleBound) return;
        this._lifecycleBound = true;

        // 监听 app-pause 事件（由 NativeApp._onPause 在 window 上触发）
        window.addEventListener('app-pause', () => {
            console.log('[后台] App 进入后台');
            this.intensifyKeepAlive();
        });
        
        // 监听 app-resume 事件（由 NativeApp._onResume 在 window 上触发）
        window.addEventListener('app-resume', () => {
            console.log('[后台] App 恢复前台');
            this.normalizeKeepAlive();
        });
        
        // 监听 visibilitychange 作为补充
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                this.intensifyKeepAlive();
            } else {
                this.normalizeKeepAlive();
            }
        });
    },
    
    // 启动保活心跳
    startKeepAlive() {
        if (this.isRunning) return;
        this.isRunning = true;
        
        // 每30秒执行一次心跳，保持 WebView 活跃
        this.keepAliveInterval = setInterval(() => {
            this.heartbeat();
        }, 30000);
        
        // 立即执行一次
        this.heartbeat();
    },
    
    // 心跳函数 - 保持 WebView 活跃
    heartbeat() {
        const timestamp = Date.now();
        AppDB.appSettings.put({ 
            key: 'last_heartbeat', 
            value: timestamp 
        }).catch(() => {});
    },
    
    // 进入后台时加强保活
    intensifyKeepAlive() {
        if (!this.isRunning) return;
        if (this.keepAliveInterval) {
            clearInterval(this.keepAliveInterval);
        }
        this.keepAliveInterval = setInterval(() => {
            this.heartbeat();
        }, 10000);
    },

    // 恢复正常保活频率
    normalizeKeepAlive() {
        if (!this.isRunning) return;
        if (this.keepAliveInterval) {
            clearInterval(this.keepAliveInterval);
        }
        this.keepAliveInterval = setInterval(() => {
            this.heartbeat();
        }, 30000);
    },
    
    // 请求忽略电池优化
    async requestBatteryOptimization() {
        try {
            const hasAsked = await AppDB.appSettings.get('battery_optimization_asked');
            
            if (!hasAsked?.value) {
                await AppDB.appSettings.put({ key: 'battery_optimization_asked', value: true });
                
                // 延迟提示，避免 App 启动时弹出
                setTimeout(() => {
                    // 尝试通过 NativeApp 请求电池优化白名单
                    if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
                        NativeApp.requestBatteryOptimization();
                    }
                }, 5000);
            }
        } catch (e) {
            console.warn('[后台] 电池优化提示失败:', e);
        }
    },
    
    // 停止保活
    stop() {
        this.isRunning = false;
        if (this.keepAliveInterval) {
            clearInterval(this.keepAliveInterval);
            this.keepAliveInterval = null;
        }
        this.stopSilentAudio();
    },

    // 运行时切换保活开关（由设置页 toggle 调用）
    async applyKeepAliveSetting(enabled) {
        if (enabled) {
            this._keepAliveDisabled = false;
            this.initSilentAudio();        // 防重复机制确保只注册一次
            this.startSilentAudio();       // 主动启动（toggle change 在用户手势内，可立即 play）
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative) {
                this.bindAppLifecycle();   // 防重复
                this.startKeepAlive();     // 内部检查 isRunning 避免重复
                if (typeof NativeApp.setBackgroundKeepAlive === 'function') {
                    try { NativeApp.setBackgroundKeepAlive(true); } catch (_) {}
                }
            }
            console.log('[保活] 已启用');
        } else {
            this._keepAliveDisabled = true;
            this.stop();                   // 内部调 stopSilentAudio + clearInterval
            if (typeof NativeApp !== 'undefined' && NativeApp.isNative
                    && typeof NativeApp.setBackgroundKeepAlive === 'function') {
                try { NativeApp.setBackgroundKeepAlive(false); } catch (_) {}
            }
            console.log('[保活] 已关闭，所有后台活动已停止');
        }
    }
};

// 初始化通知管理器
document.addEventListener('DOMContentLoaded', () => {
    NotificationManager.init();

    // 初始化后台保活管理器
    BackgroundManager.init();
});


// ===== 全局翻译设置 UI =====
document.addEventListener('DOMContentLoaded', async () => {
    if (typeof AppDB === 'undefined' || typeof AppDBReady === 'undefined') return;
    try {
        await AppDBReady;
    } catch (e) { /* 忽略 */ }

    const $ = (id) => document.getElementById(id);

    const autoToggle = $('translation-auto-toggle');
    const modeSelect = $('translation-mode-select');
    const mode1Tip = $('translation-mode-1-tip');
    const mode2Cfg = $('translation-mode-2-config');
    const mode3Cfg = $('translation-mode-3-config');
    const providerSel = $('translation-provider-select');
    const deeplFields = $('translation-deepl-fields');
    const youdaoFields = $('translation-youdao-fields');
    const baiduFields = $('translation-baidu-fields');

    if (!modeSelect) return;  // 设置页未渲染（用户尚未进入设置页等）

    // 读取已保存配置并填充
    async function loadConfig() {
        const rec = await AppDB.appSettings.get('translation-config');
        const cfg = rec?.value || { mode: 1, autoEnabled: false, provider: 'deepl', mode2Config: {}, mode3Config: {} };
        if (autoToggle) autoToggle.checked = !!cfg.autoEnabled;
        if (modeSelect) modeSelect.value = String(cfg.mode || 1);
        if (providerSel) providerSel.value = cfg.provider || 'deepl';

        const m2 = cfg.mode2Config || {};
        if ($('translation-deepl-key')) $('translation-deepl-key').value = m2.deepl?.key || '';
        if ($('translation-youdao-appkey')) $('translation-youdao-appkey').value = m2.youdao?.appKey || '';
        if ($('translation-youdao-appsecret')) $('translation-youdao-appsecret').value = m2.youdao?.appSecret || '';
        if ($('translation-baidu-appid')) $('translation-baidu-appid').value = m2.baidu?.appid || '';
        if ($('translation-baidu-secret')) $('translation-baidu-secret').value = m2.baidu?.secret || '';

        const m3 = cfg.mode3Config || {};
        if ($('translation-mode3-url')) $('translation-mode3-url').value = m3.apiUrl || '';
        if ($('translation-mode3-key')) $('translation-mode3-key').value = m3.apiKey || '';
        if ($('translation-mode3-model')) $('translation-mode3-model').value = m3.modelName || '';
        if ($('translation-mode3-temperature')) {
            const t = typeof m3.temperature === 'number' ? Math.round(m3.temperature * 10) : 3;
            $('translation-mode3-temperature').value = t;
            const tv = $('translation-mode3-temp-value');
            if (tv) tv.textContent = (t / 10).toFixed(1);
        }

        applyModeVisibility();
        applyProviderVisibility();
    }

    function applyModeVisibility() {
        const m = parseInt(modeSelect.value, 10) || 1;
        if (mode1Tip) mode1Tip.style.display = (m === 1) ? '' : 'none';
        if (mode2Cfg) mode2Cfg.style.display = (m === 2) ? '' : 'none';
        if (mode3Cfg) mode3Cfg.style.display = (m === 3) ? '' : 'none';
    }

    function applyProviderVisibility() {
        const p = providerSel?.value || 'deepl';
        if (deeplFields) deeplFields.style.display = (p === 'deepl') ? '' : 'none';
        if (youdaoFields) youdaoFields.style.display = (p === 'youdao') ? '' : 'none';
        if (baiduFields) baiduFields.style.display = (p === 'baidu') ? '' : 'none';
    }

    async function saveConfigPartial(patch) {
        const rec = await AppDB.appSettings.get('translation-config');
        const cur = rec?.value || { mode: 1, autoEnabled: false, provider: 'deepl', mode2Config: {}, mode3Config: {} };
        const next = { ...cur, ...patch };
        await AppDB.appSettings.put({ key: 'translation-config', value: next });
        return next;
    }

    // 自动开关
    if (autoToggle) {
        autoToggle.addEventListener('change', async () => {
            await saveConfigPartial({ autoEnabled: autoToggle.checked });
        });
    }

    // 模式切换
    modeSelect.addEventListener('change', async () => {
        await saveConfigPartial({ mode: parseInt(modeSelect.value, 10) || 1 });
        applyModeVisibility();
    });

    // Provider 切换
    if (providerSel) {
        providerSel.addEventListener('change', async () => {
            await saveConfigPartial({ provider: providerSel.value });
            applyProviderVisibility();
        });
    }

    // 模式 ② 保存
    const mode2Save = $('translation-mode2-save');
    if (mode2Save) {
        mode2Save.addEventListener('click', async () => {
            const rec = await AppDB.appSettings.get('translation-config');
            const cur = rec?.value || {};
            const m2 = cur.mode2Config || {};
            m2.deepl = { key: $('translation-deepl-key')?.value?.trim() || '' };
            m2.youdao = {
                appKey: $('translation-youdao-appkey')?.value?.trim() || '',
                appSecret: $('translation-youdao-appsecret')?.value?.trim() || ''
            };
            m2.baidu = {
                appid: $('translation-baidu-appid')?.value?.trim() || '',
                secret: $('translation-baidu-secret')?.value?.trim() || ''
            };
            await saveConfigPartial({ mode2Config: m2 });
            const status = $('translation-mode2-status');
            if (status) {
                status.style.color = '#10b981';
                status.textContent = '✅ 已保存';
                setTimeout(() => { status.textContent = ''; }, 2000);
            }
        });
    }

    // 模式 ② 测试
    const mode2Test = $('translation-mode2-test');
    if (mode2Test) {
        mode2Test.addEventListener('click', async () => {
            const status = $('translation-mode2-status');
            if (status) { status.style.color = '#999'; status.textContent = '测试中...'; }
            try {
                if (typeof TranslationManager === 'undefined') throw new Error('翻译模块未加载');
                // 临时构造测试配置（不强制要求先保存）
                const cfg = {
                    provider: providerSel.value,
                    mode2Config: {
                        deepl: { key: $('translation-deepl-key')?.value?.trim() || '' },
                        youdao: {
                            appKey: $('translation-youdao-appkey')?.value?.trim() || '',
                            appSecret: $('translation-youdao-appsecret')?.value?.trim() || ''
                        },
                        baidu: {
                            appid: $('translation-baidu-appid')?.value?.trim() || '',
                            secret: $('translation-baidu-secret')?.value?.trim() || ''
                        }
                    }
                };
                const result = await TranslationManager._modeFreeProvider('Hello, world.', cfg);
                if (status) {
                    status.style.color = '#10b981';
                    status.textContent = '✅ 连接成功，译文：' + (result || '(空)').slice(0, 30);
                }
            } catch (e) {
                if (status) {
                    status.style.color = '#ef4444';
                    status.textContent = '❌ ' + (e.message || String(e));
                }
            }
        });
    }

    // 模式 ③ 温度滑块
    const tempSlider = $('translation-mode3-temperature');
    const tempValue = $('translation-mode3-temp-value');
    if (tempSlider && tempValue) {
        tempSlider.addEventListener('input', () => {
            tempValue.textContent = (tempSlider.value / 10).toFixed(1);
        });
    }

    // 模式 ③ 保存
    const mode3Save = $('translation-mode3-save');
    if (mode3Save) {
        mode3Save.addEventListener('click', async () => {
            const m3 = {
                apiUrl: $('translation-mode3-url')?.value?.trim() || '',
                apiKey: $('translation-mode3-key')?.value?.trim() || '',
                modelName: $('translation-mode3-model')?.value?.trim() || '',
                temperature: ($('translation-mode3-temperature')?.value || 3) / 10
            };
            await saveConfigPartial({ mode3Config: m3 });
            const status = $('translation-mode3-status');
            if (status) {
                status.style.color = '#10b981';
                status.textContent = '✅ 已保存';
                setTimeout(() => { status.textContent = ''; }, 2000);
            }
        });
    }

    // 模式 ③ 测试
    const mode3Test = $('translation-mode3-test');
    if (mode3Test) {
        mode3Test.addEventListener('click', async () => {
            const status = $('translation-mode3-status');
            if (status) { status.style.color = '#999'; status.textContent = '测试中...'; }
            try {
                if (typeof TranslationManager === 'undefined') throw new Error('翻译模块未加载');
                const cfg = {
                    mode3Config: {
                        apiUrl: $('translation-mode3-url')?.value?.trim() || '',
                        apiKey: $('translation-mode3-key')?.value?.trim() || '',
                        modelName: $('translation-mode3-model')?.value?.trim() || '',
                        temperature: ($('translation-mode3-temperature')?.value || 3) / 10
                    }
                };
                const result = await TranslationManager._modeChatAPI('Hello, world.', cfg);
                if (status) {
                    status.style.color = '#10b981';
                    status.textContent = '✅ 连接成功，译文：' + (result || '(空)').slice(0, 30);
                }
            } catch (e) {
                if (status) {
                    status.style.color = '#ef4444';
                    status.textContent = '❌ ' + (e.message || String(e));
                }
            }
        });
    }

    // 模式 ③ 获取模型列表
    const fetchModelsBtn = $('translation-mode3-fetch-models');
    if (fetchModelsBtn) {
        fetchModelsBtn.addEventListener('click', async () => {
            const apiUrl = $('translation-mode3-url')?.value?.trim();
            const apiKey = $('translation-mode3-key')?.value?.trim();
            if (!apiUrl || !apiKey) {
                alert('请先填写 API 地址和密钥');
                return;
            }
            try {
                let url = apiUrl.replace(/\/+$/, '');
                if (!url.match(/\/v\d+/)) url += '/v1';
                url += '/models';
                const resp = await callApiViaBridge(url, { headers: { 'Authorization': `Bearer ${apiKey}` } });
                if (!resp.ok) throw new Error('HTTP ' + resp.status);
                const data = await resp.json();
                const models = (data.data || data.models || []).map(m => m.id || m.name).filter(Boolean);
                const sel = $('translation-mode3-model-select');
                if (sel && models.length > 0) {
                    sel.innerHTML = models.map(m => `<option value="${m}">${m}</option>`).join('');
                    sel.style.display = '';
                    sel.addEventListener('change', () => {
                        $('translation-mode3-model').value = sel.value;
                    });
                    alert(`成功获取 ${models.length} 个模型`);
                } else {
                    alert('未获取到任何模型');
                }
            } catch (e) {
                alert('获取失败: ' + e.message);
            }
        });
    }

    await loadConfig();
});
