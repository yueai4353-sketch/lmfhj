// ===== 统一数据库定义 =====
// PhoneSimulator - 手机模拟器统一数据库
// 支持双后端: Web/PWA 使用 IndexedDB (Dexie), APK 使用 SQLite

// ===== Dexie 版本 (Web/PWA) =====
const _cartIsoKey = (new URLSearchParams(window.location.search)).get('cart_isolated');
const _safeIsoKey = _cartIsoKey ? _cartIsoKey.replace(/[^a-zA-Z0-9_]/g, '_') : null;
const _appDbName = _safeIsoKey ? `PhoneSimulator_${_safeIsoKey}` : 'PhoneSimulator';
const DexieAppDB = new Dexie(_appDbName);

// 定义数据库版本和表结构
DexieAppDB.version(4).stores({
    // ===== 语音缓存（v4 新增）=====
    voiceCache: 'id, contactId, textHash, createdAt',   // TTS 语音缓存
    // ===== 聊天消息（已有，保持兼容）=====
    messages: '++id, contactId, fullTimestamp, [contactId+fullTimestamp]',
    
    // ===== 微信 - 联系人与社交 =====
    contacts: 'id, wechatId, name',                     // 微信联系人
    personas: 'id, name, wechatId',                     // 人设库（meet app）
    friendRequests: '++id, timestamp, status',          // 好友申请
    groupChats: 'id, name, timestamp',                  // 群聊
    contactTags: 'contactId',                           // 联系人标签
    
    // ===== 微信 - 朋友圈 =====
    moments: '++id, userId, timestamp',                 // 朋友圈动态
    myMoments: '++id, timestamp',                       // 我的朋友圈
    contactMoments: '++id, contactId, timestamp',       // 联系人朋友圈
    momentsCover: 'key',                                // 朋友圈封面（单条）
    momentGroups: 'id, name',                           // 朋友圈分组
    
    // ===== 微信 - 记忆系统 =====
    memories: '++id, contactId, date, timestamp, [contactId+date]',  // AI 记忆
    
    // ===== 微信 - 线下见面 =====
    offlineMeetingStates: '&contactId, isOffline, location, startTime',  // 线下见面状态
    
    // ===== 微信 - 联系人配置 =====
    contactSettings: 'contactId',  // 每个联系人的独立配置（备注、背景、记忆设置等）
    contactAddresses: 'contactId',                      // 联系人地址
    
    // ===== 微信 - 其他数据 =====
    pinnedChats: '++id, chatId',                        // 置顶聊天
    customEmojis: '++id, timestamp',                    // 自定义表情
    dreams: 'id, timestamp',                            // 梦境记录
    
    // ===== 钱包 =====
    wallet: 'key',                                      // 钱包余额（单条）
    bankCards: '++id, cardNumber',                      // 银行卡
    
    // ===== meet.js - 人设系统 =====
    likedPersonas: 'id, timestamp',                     // 喜欢的人设
    worldbooks: 'id, name',                             // 世界书
    worldbookCategories: 'id, name',                    // 世界书分类
    
    // ===== 无尽夏（社交论坛）=====
    esPosts: '++id, subsection, authorId, timestamp',   // 帖子
    esAccounts: 'id, username',                         // 账号
    esNotifications: '++id, recipientId, timestamp',    // 通知
    esMessages: '++id, fromId, toId, timestamp',        // 私信
    esSubsections: 'id, name',                          // 板块
    esUsers: 'id, username',                            // 虚拟用户
    
    // ===== 全局配置 =====
    appSettings: 'key',  // 全局配置（API、主题、字体等）
    
    // ===== script.js - 系统设置 =====
    weatherData: 'key',                                 // 天气配置和预报
    virtualCalendar: 'key',                             // 虚拟日历配置
    cssSchemes: 'id, name',                             // CSS 主题方案
    noteWidgets: 'key',                                 // 小组件数据
    
    // ===== 其他应用 =====
    workRecords: '++id, timestamp',                     // 打工记录
    traces: '++id, contactId, timestamp',               // 踪迹记录
    monitorLists: 'key',                                // 监控列表
    bottles: '++id, timestamp',                         // 漂流瓶
    phoneChecks: '++id, timestamp',                     // 查手机记录
    
    // ===== 眠梦（助眠系统）=====
    dreamlandSessions: '++id, contactId, timestamp',    // 助眠会话记录
    dreamlandSettings: 'key',                           // 眠梦配置（金币等）
    dreamlandAssets: '++id, type, name',                // 素材库（白噪音、背景等）
    dreamlandPurchases: '++id, itemId, timestamp',      // 商城购买记录
    
    // ===== 云栖（家园系统）=====
    gardenMessages: '++id, companionId, timestamp, type, content, sender',  // 家园聊天记录
    gardenSaves: 'personaId, lastPlayed'  // 家园存档（personaId 为主键）
});

// ===== v5: 本地媒体系统（共伴-本地模式）=====
DexieAppDB.version(5).stores({
    novels: 'id, name, author, addTime, lastReadTime',  // 小说库
    novelSettings: 'key'                                 // 小说阅读器设置
});

// ===== v6: 视频系统 =====
DexieAppDB.version(6).stores({
    videos: 'id, name, addTime, lastPlayTime',          // 视频库
    videoSettings: 'key'                                 // 视频播放器设置
});

// ===== v7: 漫画系统 =====
DexieAppDB.version(7).stores({
    comics: 'id, name, author, addTime, lastReadTime',  // 漫画库
    comicSettings: 'key'                                 // 漫画阅读器设置
});

// ===== v8: AI 日程系统 =====
DexieAppDB.version(8).stores({
    aiSchedules: '++id, contactId, date, [contactId+date]',  // AI 生成的每日日程
    scheduleApiConfig: 'key'                                  // 日程专用副 API 配置
});

// ===== v9: 查手机系统 =====
DexieAppDB.version(9).stores({
    phoneProfiles: 'contactId, lastChecked',                     // 联系人手机档案（密码、解锁状态）
    phoneContacts: '++id, ownerContactId, name',                 // AI手机虚拟联系人
    phoneChatLogs: '++id, ownerContactId, virtualContactName, timestamp',  // AI手机虚拟聊天
    phoneFinance: '++id, ownerContactId, type, timestamp',       // AI财务数据
    phoneAlbum: '++id, ownerContactId, isHidden, timestamp',     // AI相册
    phoneSearchHistory: '++id, ownerContactId, timestamp, isDeleted',  // AI搜索记录
    phoneMemos: '++id, ownerContactId, isLocked, timestamp',     // AI备忘录
    phoneCheckLogs: '++id, contactId, direction, timestamp, wasDiscovered'  // 查手机行为日志
});

// ===== v10: 关系网系统 =====
DexieAppDB.version(10).stores({
    relationships: '++id, [ownerType+ownerId], [targetType+targetId]'  // 人设关系网（AI人设+用户人设）
});

// ===== v11: 查手机系统扩展 =====
DexieAppDB.version(11).stores({
    phoneChatLogs: '++id, ownerContactId, npcRelationshipId, timestamp, [ownerContactId+npcRelationshipId]',
    phoneContent: '++id, ownerContactId, category, subType, timestamp, isDeleted, [ownerContactId+category]',
    phoneEvidence: '++id, ownerContactId, sourceType, timestamp, isLinked'
});

// ===== v12: 桌宠/形象库系统 =====
DexieAppDB.version(12).stores({
    petModels: '++id, contactId, type, createdAt',
    petChats: '++id, contactId, timestamp, [contactId+timestamp]'
});

// ===== v13: 桌宠记忆系统 =====
DexieAppDB.version(13).stores({
    petMemories: '++id, contactId, timestamp, [contactId+timestamp]'
});

// ===== v14: 桌宠预设消息系统 =====
DexieAppDB.version(14).stores({
    petPresetMessages: '++id, contactId, configId, type, [contactId+type]'
});

// ===== v15: 衣帽间系统 =====
DexieAppDB.version(15).stores({
    wardrobeItems: '++id, contactId, owner, category, source, deliveryStatus, [contactId+category], [contactId+owner]',
    wardrobeOutfits: '++id, contactId, owner, [contactId+owner]',
    wardrobeDaily: '++id, contactId, date, [contactId+date]',
    wardrobeTrash: '++id, contactId, thrownDate, [contactId+thrownDate]',
    wardrobeRoomLayout: '&contactId'
});

// ===== v16: 监视机器人系统 =====
DexieAppDB.version(16).stores({
    spyRobots: '++id, contactId, status, disguiseType, deployTime',
    spyReports: '++id, contactId, messageId, timestamp, [contactId+timestamp]',
    spyUpgrade: 'id'
});

// ===== v17: 小说转发注入系统 =====
DexieAppDB.version(17).stores({
    novelForwards: '[contactId+novelId], contactId, novelId'
});

// ===== v18: 感知刺激值引擎状态 =====
DexieAppDB.version(18).stores({
    stimulusStates: '&contactId'
});

// ===== v19: 记忆系统五层架构升级 =====
// 对应《记忆系统升级规划》第二章(五层模型)、第十章(Schema)、14.5(情绪底色)、8.1(记忆整合)
// memories 表扩展字段(recallCount/stability/lastRecallTime/coreWorthy/coreReason/
//   emotionalIntensity/entities/archived/partnerReaction/myReaction/unspoken/
//   sensoryDetails/emotionalSnapshot/corrections/reconsolidationLog)不进索引，旧记录为 undefined，代码侧 ?? 兜底
DexieAppDB.version(19).stores({
    // memories 表：新增 [contactId+timestamp] 复合索引，支持按时间倒序高效查询
    memories: '++id, contactId, date, timestamp, [contactId+date], [contactId+timestamp]',

    // 核心记忆（第二章第一节）—— 永不衰减，每联系人上限 50 条
    core_memories: '++id, contactId, date, createdAt',

    // 语义记忆（第二章第三节 + 13.2期待 + 13.3仪式 + 14.17信念）
    // [contactId+key] 用于同联系人同 key 去重
    semantic_memories: '++id, contactId, category, subject, key, [contactId+category], [contactId+key]',

    // 情感记忆（第二章第四节）—— emotion_association / emotional_peak / emotional_pattern
    emotional_memories: '++id, contactId, type, trigger, [contactId+type]',

    // 自我记忆（第二章第五节）—— growth / reflection / narrative 等
    self_memories: '++id, contactId, type, date',

    // 情绪底色（14.5）—— 每联系人恰好一条，写入用 .put() 不用 .add()
    emotional_baselines: '&contactId',

    // 记忆整合档案（8.1）—— 低重要性模糊记忆合并概要
    consolidated_memories: '++id, contactId, dateRange'
});

// ===== v20: 共伴音乐系统 =====
// 数据范式（仿网易云）：musics 是共享歌曲池，musicPlaylists 用 songIds[] 引用 musics
// → 一首歌可同时存在于多个歌单，节省空间（尤其 local-small 的 Blob 文件）
//
// 字段约定（不进 schema，代码必须遵守）：
//   musics: { id, title, artist, album?, cover?, duration?, source,
//             audioUrl?, neteaseId?, blob?, fileName?, fileSize?, lyrics?,
//             addTime, lastPlayTime? }
//     source: 'online' | 'url' | 'local-small' | 'local-large'
//     blob: 仅 source='local-small' 存在
//     audioUrl: source='url'/'online' 时使用（与 ChatBGM songInfo.audioUrl 字段一致）
//   musicPlaylists: { id, name, cover?, description?, songIds, isLikePlaylist?,
//                     createTime, lastPlayTime? }
//     id=1 保留给默认"我喜欢"歌单（由 MusicPlayer.ensureLikePlaylist 创建/重建）
//   musicSettings: { key, value }
//     key='settings' → { loopMode, volume } 配置聚合
//     key='lastPlayed' → { playlistId, songId, position } 续播状态（写频繁，单独存）
DexieAppDB.version(20).stores({
    musics: 'id, title, artist, source, addTime, lastPlayTime',
    musicPlaylists: 'id, name, createTime, lastPlayTime',
    musicSettings: 'key'
});

// ===== v21: 线下背景音（白噪音）系统 =====
// 字段约定（不进 schema，代码遵守）：
//   ambientSounds: {
//     id,                    // ++id 自增
//     name: string,          // 用户可改名（默认取 freesound 原名前 30 字）
//     source: 'freesound'|'url',
//     sourceId: string,      // freesound 数字 id（去重用）
//     url: string,           // sound.previews['preview-hq-mp3'] 优先, fallback lq
//     tags: string[],        // 用户打的关键词，存原文（matchAndPlay 时再 lowercase）
//     loop: boolean,         // 用户试听后勾选；默认 true
//     defaultVolume: number, // 0..1，默认 0.5
//     duration: number,      // 秒，纯展示
//     addTime: number        // Date.now()
//   }
// 全局开关存在 appSettings:
//   { key: 'ambient_enabled', value: boolean }      // 默认 false
//   { key: 'ambient_master_volume', value: 0..1 }    // 默认 0.7
//   { key: 'ambient_fade_ms', value: number }        // 默认 500
DexieAppDB.version(21).stores({
    ambientSounds: '++id, source, sourceId, addTime'
});

// ===== v22: 情事了了（成书功能）=====
// 字段约定（不进 schema，代码遵守）—— 具体字段在第二步实现 BookProcessor / BookBuilder 时落定:
//   qingshiProcessed: { id, contactId, messageId, fullTimestamp, sceneTags[], emotionScore,
//                       isHighlight, stagePhase, processedAt, processorVersion }
//   qingshiBooks: { id, contactId, title, coverHtml, status, createdAt, schemaVersion }
//     status: 'draft' | 'generating' | 'ready'
//   qingshiChapters: { id, bookId, orderIndex, phaseName, narration, summary,
//                      bgmRef, messageRefs[] }
//   qingshiDesign: { bookId, themeColor, fontFamily, decorationStyle, ... }  // bookId 主键
//   qingshiAnnotations: { id, bookId, code, comment, isCurated, displayOrder }
//
// 全局开关存在 appSettings:
//   { key: 'qingshi_retrospect_migrated', value: { version, migratedAt, stats, cost } }
DexieAppDB.version(22).stores({
    qingshiProcessed: '++id, contactId, fullTimestamp, [contactId+fullTimestamp]',
    qingshiBooks: '++id, contactId, createdAt',
    qingshiChapters: '++id, bookId, [bookId+orderIndex]',
    qingshiDesign: 'bookId',
    qingshiAnnotations: '++id, bookId, [bookId+displayOrder]'
});

// ===== v23: 情事了了 - 现实痕迹（邮件发送日志）=====
// 字段约定（不进 schema，代码遵守）:
//   qingshiEmailLog: { id, contactId, charName, mode, subject, body,
//                      recipient, recipientName, fromName, status,
//                      errorCode?, sentAt }
//     mode: 'manual' | 'auto' | 'scheduled'
//     status: 'sent' | 'failed'
DexieAppDB.version(23).stores({
    qingshiEmailLog: '++id, contactId, sentAt, status'
});

// ===== v24: 情事了了 - 现实痕迹 · 定时寄信 =====
// 字段约定（不进 schema，代码遵守）:
//   qingshiEmailSchedules: {
//     id, contactId, charName, recipient, enabled,
//     type,                  // 'interval' | 'daily' | 'random'
//     intervalHours?,        // type='interval' 时使用
//     dailyTime?,            // type='daily' 时使用,格式 'HH:MM'
//     randomDays?,           // type='random' 时使用,周期天数
//     lastTriggerAt?,        // 上次触发时间戳 (ms)
//     nextTriggerAt?,        // type='random' 时下次触发时间戳 (ms)
//     createdAt, updatedAt
//   }
// enabled 不进索引(布尔索引 Dexie 不友好,代码层 .filter)
DexieAppDB.version(24).stores({
    qingshiEmailSchedules: '++id, contactId'
});

// ===== v25: 情事了了 - 现实痕迹 · 信件回复链 =====
// 字段约定(qingshiEmailLog 扩展,不进 schema):
//   parentId          - 这封信回的是哪封 log (null=主动发起)
//   userReplies       - 数组,每条:{text,at,decided,wantReply,decidedAt,rejectReason,childLogId}
//   scheduledSendAt   - status='pending_send' 时的计划发送时间戳
// status 加新值: 'pending_send' (char 决定回但未到时间)
DexieAppDB.version(25).stores({
    qingshiEmailLog: '++id, contactId, sentAt, status, parentId, scheduledSendAt'
});

// ===== v26: 我谕（自定义道具）系统 =====
// 字段约定(不进 schema,代码层遵守,见 wuyu.js):
//   wuyuItems:  { id, name, emoji, appearance, usage, charCognition, buffEffect,
//                 trigger:{mode,keywords,hitCount,timeoutMsgs},
//                 end:{mode,msgCount,durationMin,keywords,hitCount},
//                 enterNarration, exitNarration,
//                 createdAt, updatedAt, lastUsedAt }
//   wuyuActive: { contactId(主键), itemId, itemSnapshot, state, deliveredAt,
//                 activatedAt, msgCounterRemaining, endHitCounter,
//                 triggerHitCounter, pendingMsgCounter }
DexieAppDB.version(26).stores({
    wuyuItems: '++id, lastUsedAt, updatedAt',
    wuyuActive: '&contactId'
});

// ===== v27: char 相册系统 =====
// 字段约定（不进 schema，代码层遵守，见 char-album.js）：
//   charAlbumCategories: {
//     id, contactId, name, sortOrder, isDefault?, createdAt
//   }
//   charAlbumImages: {
//     id, contactId, categoryId,
//     source: 'upload' | 'url' | 'search' | 'aigen',
//     thumbnailData?,   // 200×200 JPEG q=0.70 dataUrl (~15KB)，列表渲染用
//     imageData?,       // 1280px JPEG q=0.85 dataUrl (~250KB)，详情/聊天用
//     url?,             // 外链（source='url' 时使用）
//     mimeType?, originalFileSize?, fileSize?, fileName?,
//     description,      // 默认空串，批次2 命中查询的源（模糊匹配走内存 filter）
//     tags?, addedAt,
//     addedBy: 'user' | 'char_search' | 'ai_gen'
//   }
// 存储模式：dataUrl（参考 desktop-pet.js 2D 模式，备份天然兼容 auto-backup.js:335 JSON.stringify）
// AI 生图开关：存 contactSettings.charAlbum.aiGenEnabled（per-char，A5 阶段实施）
DexieAppDB.version(27).stores({
    charAlbumCategories: '++id, contactId, [contactId+sortOrder]',
    charAlbumImages: '++id, contactId, categoryId, source, [contactId+categoryId]'
});

// ===== v28: 宴卡（HTML 游戏卡带库）=====
DexieAppDB.version(28).stores({
    cartGames: '++id, createdAt'        // 游戏卡带：fileName/customName/blob/cover/createdAt/lastPlayedAt
});

// ===== v29: 宴卡游戏 log（char 玩 HTML 网页的行动+独白记录）=====
DexieAppDB.version(29).stores({
    cartGameLogs: '++id, gameId, charId, timestamp, [gameId+charId]'
});

// ===== 统一使用 IndexedDB (Dexie) =====
const AppDB = DexieAppDB;
const AppDBReady = DexieAppDB.open().then(() => {
    console.log('✅ AppDB 初始化成功');
    return true;
}).catch(error => {
    console.error('❌ AppDB 初始化失败:', error);
    alert('数据库初始化失败，请刷新页面重试');
    return false;
});

// 导出到全局
window.AppDB = AppDB;
window.AppDBReady = AppDBReady;
window.DexieAppDB = DexieAppDB;

// ===== 全局翻译功能：一次性数据迁移 =====
// 1) 删除 contactSettings.voice.outputLanguage（已废弃，TTS 改为直接朗读原文）
// 2) 给 contacts.persona 补默认 nativeLanguage='zh'
// 3) 清空 voiceCache（旧 cache key 含 langSuffix，键格式已变）
async function _runTranslationMigrationOnce() {
    try {
        await AppDBReady;
        const flag = await AppDB.appSettings.get('migration_translation_v1');
        if (flag?.value) return;

        // 1) 清 contactSettings.voice.outputLanguage
        const settingsList = await AppDB.contactSettings.toArray();
        for (const s of settingsList) {
            if (s.voice && 'outputLanguage' in s.voice) {
                delete s.voice.outputLanguage;
                await AppDB.contactSettings.put(s);
            }
        }

        // 2) 给 contacts.persona 补默认 nativeLanguage='zh'
        const contacts = await AppDB.contacts.toArray();
        for (const c of contacts) {
            if (c.persona && !c.persona.nativeLanguage) {
                c.persona.nativeLanguage = 'zh';
                await AppDB.contacts.put(c);
            }
        }

        // 3) 清空 voiceCache（旧 cache key 含 langSuffix）
        await AppDB.voiceCache.clear();

        await AppDB.appSettings.put({ key: 'migration_translation_v1', value: true });
        console.log('[Migration] 全局翻译功能初始化迁移完成');
    } catch (e) {
        console.error('[Migration] 全局翻译初始化迁移失败:', e);
    }
}
_runTranslationMigrationOnce();
