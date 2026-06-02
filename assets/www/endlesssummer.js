/**
 * 无尽夏论坛 - EndlessSummerManager
 * 功能：古早论坛风格的匿名交流社区
 */

const EndlessSummerManager = {
    posts: [],
    accounts: [],
    currentAccount: null,
    isLoggedIn: false,
    currentCategory: 'all',
    currentPostId: null,
    notifications: [], // 消息通知数组
    privateMessages: [], // 私信数组
    avatarList: ['🌅', '🌊', '🌸', '🍃', '⭐', '🌙', '☀️', '🌈', '🎭', '🎨', '📚', '✨'],
    subsections: [], // 子区配置数组
    currentSubsection: null, // 当前子区ID
    currentPage: 1, // 当前详情页页码
    currentQuote: null, // 当前引用信息 {floor, author, content}
    currentSubsectionPage: 1, // 当前子区页码
    POSTS_PER_PAGE: 20, // 每页显示的楼层数
    SUBSECTION_POSTS_PER_PAGE: 15, // 子区每页显示的帖子数
    SUBSECTION_VERSION: 7, // 子区数据版本号，更新默认版规时递增
    lastRefreshTime: 0, // 上次刷新时间
    REFRESH_COOLDOWN: 5000, // 刷新冷却时间（5秒）
    virtualUsers: [], // 虚拟用户数组
    userNameIndex: {}, // 用户名->ID映射
    currentUserId: null, // 当前查看的用户ID
    isGeneratingPosts: false, // 防止AI生成帖子重复调用
    isPublishing: false, // 防止重复发帖
    isReplying: false, // 防止重复回复
    
    // 全局AI生成提示词（系统级，用户不可见）
    GLOBAL_PROMPT: `你是"无尽夏"论坛的内容生成助手。

【论坛定位】
匿名交流社区，用户可自由发表各类内容。

【基础原则】
1. 真实自然的表达，避免AI腔调
2. 根据板块特性调整内容风格
3. 尊重用户隐私，匿名环境
4. 语言流畅，贴近人类表达

请结合大区和子区的具体要求生成内容。`,
    
    // 大区AI指引（系统级，用户不可见）
    SECTION_PROMPTS: {
        creation: `【创作区AI指引】

你正在创作原创小说的章节内容。

【基本认知】
- 每个帖子 = 一部连载小说
- 每个楼层 = 一个章节或互动
- 首楼 = 作品简介（详细介绍故事背景、人物、主要情节）
- 后续楼层 = 章节正文或读者评论

【章节格式】
作者风格多样，可以是：
- 规范式：第一章、第二章
- 简洁式：1. 2. 3.
- 无标式：直接写内容
- 引入式："对白" 开头
- 其他个性化格式

【创作元素】
小说可以包含但不限于：
- 场景与环境
- 人物与对话
- 心理与情感
- 情节与冲突
- 任何你认为必要的文学元素

【创作自由】
- 文风、体裁、手法完全自由
- 题材、主题、风格不受限制
- 根据故事需要自行把握一切

【输出格式】
- 直接输出章节正文
- 不添加"本章完"等元标记
- 保持沉浸式阅读体验

请参考子区版规的要求进行创作。`,
        
        discussion: `【交流区AI指引】

你正在为交流区生成讨论帖或分享帖。

【内容类型】日常分享、话题讨论、经验交流
【表达方式】随笔、日记、吐槽、感悟
【风格】轻松自然、贴近生活、真实随性

【写作方向】
1. 日常类：生活琐事、心情感受、所见所闻
2. 讨论类：观点表达、话题探讨、经验分享
3. 随笔类：散文随笔、即兴创作、短篇故事

【表达建议】
- 第一人称为主，增强代入感
- 可以吐槽、调侃、自嘲
- 贴近真实生活，有共鸣点
- 可以不完整、碎片化，像真实的网络发帖

请参考子区版规的要求生成内容。`,
        
        affairs: `【版务区AI指引】

你正在为版务区生成公告、规则或反馈内容。

【内容类型】官方公告、规则说明、活动通知、问题反馈
【语气】正式但不刻板，友好且有条理
【结构】清晰的分点、编号、标题

【写作规范】
1. 公告类：【公告标题】+发布时间+正文+签名
2. 规则类：条款清晰、逻辑严密、易于理解
3. 活动类：时间地点、参与方式、奖励说明
4. 反馈类：问题描述+建议方案+期望结果

仅管理员可发布公告内容。

请参考子区版规的要求生成内容。`
    },

    /**
     * 初始化
     */
    async init() {
        await this.loadData();
        this.bindEvents();
        this.checkLoginState();
        // 初始化时更新子版块显示状态
        this.updateSubsectionVisibility();
    },

    /**
     * 加载所有数据
     */
    async loadData() {
        // 检查数据版本，清除旧版本的内置数据
        const versionRecord = await AppDB.appSettings.get('endlesssummer_data_version');
        const dataVersion = versionRecord?.value;
        if (!dataVersion || dataVersion !== '2.2') {
            await AppDB.esPosts.clear();
            await AppDB.esAccounts.clear();
            await AppDB.appSettings.delete('endlesssummer_is_logged_in');
            await AppDB.appSettings.delete('endlesssummer_current_account');
            await AppDB.appSettings.put({ key: 'endlesssummer_data_version', value: '2.2' });
        }
        
        // 加载帖子
        this.posts = await AppDB.esPosts.toArray() || [];
        
        // 加载账号
        this.accounts = await AppDB.esAccounts.toArray() || [];
        
        // 确保管理员账号存在且唯一
        let adminAccount = this.accounts.find(acc => acc.id === 'admin_001');
        if (!adminAccount) {
            adminAccount = this.createAdminAccount();
            this.accounts.unshift(adminAccount);
            await this.saveAccounts();
            
            // 首次创建时，生成版务区内置帖子
            await this.createAdminPosts();
        }
        
        // 加载登录状态
        const loginRecord = await AppDB.appSettings.get('endlesssummer_is_logged_in');
        this.isLoggedIn = loginRecord?.value === true || loginRecord?.value === 'true';
        
        // 加载当前账号
        const accountRecord = await AppDB.appSettings.get('endlesssummer_current_account');
        const currentAccountId = accountRecord?.value;
        this.currentAccount = this.accounts.find(acc => acc.id === currentAccountId) || null;
        
        // 加载通知和私信
        this.notifications = await AppDB.esNotifications.toArray() || [];
        this.privateMessages = await AppDB.esMessages.toArray() || [];
        
        // 加载子区配置
        await this.loadSubsections();
        
        // 加载虚拟用户数据
        await this.loadUsers();
    },

    /**
     * 加载子区配置
     */
    async loadSubsections() {
        const subsections = await AppDB.esSubsections.toArray();
        const versionRecord = await AppDB.appSettings.get('endlesssummer_subsections_version');
        const savedVersion = parseInt(versionRecord?.value || '0');
        
        if (subsections.length > 0 && savedVersion >= this.SUBSECTION_VERSION) {
            // 版本匹配，直接加载
            this.subsections = subsections;
        } else {
            // 版本不匹配或首次加载，使用默认版规并更新版本
            await this.initializeDefaultSubsections();
            await AppDB.appSettings.put({ key: 'endlesssummer_subsections_version', value: this.SUBSECTION_VERSION.toString() });
        }
    },

    /**
     * 初始化默认子区配置
     */
    async initializeDefaultSubsections() {
        this.subsections = [
            {
                id: 'jichun',
                name: '寄春',
                parentSection: 'creation',
                prompt: `【寄春】版规

欢迎来到寄春板块！本版是原创文学创作区，致力于为作者提供自由创作空间。

【版面定位】
本版专注于原创小说连载，包括但不限于现代言情、古代穿越、玄幻修仙、科幻未来等题材。
支持各类性向作品：BG、BL、GB、GL等，创作自由，尊重多元。

【发帖须知】
1. 本版只接受原创作品，严禁转载、抄袭
2. 发帖格式：首楼需包含详细的作品简介（介绍故事背景、人物、主要情节）
3. 标题规范：直接填写作品名，系统会根据分类自动添加标签
4. 更文要求：每次更新不少于500字，请在原帖楼层回复更新
5. 回帖互动：读者可在楼层评论、催更、打赏

【内容规定】
✓ 允许：各类题材、文风不限、情感描写尺度自由把握
✗ 禁止：
  - 涉政内容及现实政治影射
  - 纯色情目的的无剧情堆砌
  - 过度暴力血腥的猎奇描写
  - 任何涉及未成年人的性相关内容
  - 标题含粗口、低俗词汇

【文章管理】
- 修改文章：可随时编辑楼层内容
- 删除文章：请至【版务区-修文删文登记楼】申请，由管理员处理
- 断更弃坑：请在帖内说明，方便读者知晓

【违规处理】
初次违规：警告+删帖
再次违规：禁言7天
严重违规：永久封禁

祝各位太太文思泉涌，产粮愉快！`,
                canDelete: false
            },
            {
                id: 'weidong',
                name: '未冬',
                parentSection: 'creation',
                prompt: `【未冬】版规

欢迎来到未冬板块！本版是同人文学创作区，为同人作者提供创作交流空间。

【版面定位】
本版专注于同人小说连载，支持各类IP的二次创作，包括：
- 小说同人：网文、出版文学作品的同人创作
- 游戏同人：各类游戏世界观、角色的衍生创作
- 动漫同人：动画、漫画作品的二次创作
- 影视同人：电影、电视剧的角色延伸故事
支持各类性向作品：BG、BL、GB、GL等，创作自由，尊重多元。

【发帖须知】
1. 本版只接受同人作品，需在标题或简介中注明原作
2. 发帖格式：首楼需包含作品简介（原作背景、人物设定、同人剧情）
3. 标题规范：格式为"[原作名]作品名"，系统会根据分类自动添加标签
4. 更文要求：每次更新不少于500字，请在原帖楼层回复更新
5. 回帖互动：读者可在楼层评论、催更、打赏

【内容规定】
✓ 允许：各类题材、文风不限、情感描写尺度自由把握
✓ 允许：OOC（人物性格改编）、AU（平行世界设定）、原创角色加入
✗ 禁止：
  - 涉政内容及现实政治影射
  - 纯色情目的的无剧情堆砌
  - 过度暴力血腥的猎奇描写
  - 任何涉及未成年人的性相关内容
  - 标题含粗口、低俗词汇
  - 恶意抹黑原作、攻击原作者或其他作者

【文章管理】
- 修改文章：可随时编辑楼层内容
- 删除文章：请至【版务区-修文删文登记楼】申请，由管理员处理
- 断更弃坑：请在帖内说明，方便读者知晓

【违规处理】
初次违规：警告+删帖
再次违规：禁言7天
严重违规：永久封禁

愿各位太太笔下角色鲜活，同人创作精彩纷呈！`,
                canDelete: false
            },
            {
                id: 'lieyu',
                name: '冽雨',
                parentSection: 'creation',
                prompt: `【冽雨】版规

欢迎来到冽雨板块！本版是电影感情感故事区，为喜欢细腻叙事的作者提供创作空间。

【版面定位】
本版专注于具有电影质感的情感故事创作，包括但不限于：
- 久别重逢：多年后的再次相遇，物是人非的感慨
- 爱人错过：擦肩而过的遗憾，无法言说的心意
- 破镜重圆：经历离散后的重新拥抱，伤痕中的和解
- 宿命羁绊：跨越时空的牵绊，命中注定的相遇
- 遗憾救赎：带着悔意的弥补，用余生治愈的故事

支持各类背景设定：现代都市、民国风云、古风意境、科幻未来，只要故事有画面感、有情感张力。

【创作要求】
1. 注重镜头感与氛围营造，像在写一场电影
2. 情感描写细腻克制，留白比直白更动人
3. 标题建议使用诗意化表达，如"雨停之前""迟来的告白"
4. 每次更新不少于800字，给故事足够的情绪铺陈空间
5. 鼓励使用环境渲染、细节描写、内心独白等电影化手法

【内容风格】
✓ 推荐：
  - 有画面感的场景描写（雨、光影、街道、老房子...）
  - 克制而有力的情感表达
  - 时间跨度较大的故事线（岁月感）
  - 带有遗憾美学的叙事
  - 开放式或留白式结尾

✓ 允许：各类性向（BG/BL/GB/GL）、悲剧结局、虐文、刀子文
✗ 不适合本版：
  - 快节奏爽文、打怪升级文
  - 纯甜宠无虐的轻松小品
  - 重口味猎奇向作品
  - 过度工业化的网文套路

【内容规定】
✗ 禁止：
  - 涉政内容及现实政治影射
  - 纯色情目的的无剧情堆砌
  - 任何涉及未成年人的性相关内容
  - 标题含粗口、低俗词汇

【文章管理】
- 修改文章：可随时编辑楼层内容
- 删除文章：请至【版务区-修文删文登记楼】申请，由管理员处理
- 断更弃坑：请在帖内说明，遗憾也是一种结局

【违规处理】
初次违规：警告+删帖
再次违规：禁言7天
严重违规：永久封禁

愿你笔下的故事，如雨落屋檐，如光透窗棂，留下岁月的痕迹。`,
                canDelete: false
            },
            {
                id: 'chahua',
                name: '茶花',
                parentSection: 'discussion',
                prompt: `【茶花】版规

欢迎来到茶花板块！本版是日常闲聊区，像一场悠闲的下午茶，分享生活中的点点滴滴。

【版面定位】
本版是轻松的交流空间，适合发布：
- 日常碎碎念：今天吃了什么、天气好不好、心情如何
- 生活分享：有趣的经历、好物推荐、旅行见闻
- 心情树洞：小烦恼、小确幸、想法和感悟
- 话题讨论：热门话题、观点交流、经验请教
- 随手拍照：美食、风景、日落、猫猫狗狗
- 求助提问：生活难题、选择困难、求建议

【发帖建议】
1. 随心所欲：想到什么说什么，不需要长篇大论
2. 字数随意：一句话也行，几千字也欢迎
3. 标题轻松：不需要正式，口语化、emoji都可以
4. 配图自由：有图有真相，没图也能聊
5. 互动为主：多回复别人的帖子，让板块有人气

【内容氛围】
✓ 鼓励：
  - 真实、自然、不装的表达
  - 友善、温暖、有共鸣的互动
  - 生活化、接地气的话题
  - 轻松幽默的吐槽和调侃
  - 给予建议、安慰、陪伴

✓ 欢迎：
  - 日常流水账（今天干了啥）
  - 心情发泄（开心的、难过的都行）
  - 求助求安慰（这里有人陪你）
  - 分享好物好店（种草拔草）
  - 闲聊八卦（不涉及攻击）

✗ 禁止：
  - 人身攻击、恶意嘲讽
  - 地域歧视、性别对立
  - 引战、撕逼、挂人
  - 涉政内容及敏感话题
  - 广告、营销、引流

【友善公约】
- 尊重不同观点，理性讨论
- 不强行说教，不道德绑架
- 对求助贴给予善意回应
- 看不惯的帖子可以略过，不必攻击
- 记住：这里是放松的地方，不是战场

【违规处理】
轻度违规：提醒+删帖
恶意攻击：禁言3-7天
严重违规：永久封禁

愿这里成为你的小小树洞，有人倾听，有人陪伴。`,
                canDelete: false
            },
            {
                id: 'yemeng',
                name: '夜梦',
                parentSection: 'discussion',
                prompt: `【夜梦】版规

欢迎来到夜梦板块。

这里是关于梦里的那个人的地方。

【写下你的梦】

昨晚又梦见你了。
梦里你还在。
唯有梦里能见你。

- 记录梦见了谁
- 梦里发生了什么
- 醒来是什么感受
- 想对那个人说的话

一句话也好，长长的梦境也好，都可以。

【这里可以写】

- 梦见了思念的人
- 梦见了已经不在的人
- 梦见了见不到的人
- 梦见了错过的人
- 梦见了离开的宠物
- 梦里的重逢、拥抱、对话
- 醒来发现只是梦的失落

【这里是温柔的】

- 每个人的思念都值得被尊重
- 没有人会嘲笑你的梦
- 你可以说"我想你"
- 你可以说"对不起"
- 你可以说"再见"

【不欢迎】

- 引战、攻击、嘲讽
- 涉政、暴力、色情
- 广告、营销

愿梦里有你想见的人。`,
                canDelete: false
            },
            {
                id: 'yuting',
                name: '雨亭',
                parentSection: 'discussion',
                prompt: `【雨亭】版规

欢迎来到雨亭。

雨声很大，没有人会听见。

那些说不出口的话，在这里可以说出来。

【写在这里】

- 想说但不敢说的
- 来不及说的
- 说了也没用的
- 不能说的

写给谁都可以。
一句话也好，一封信也好。

【这里是安全的】

- 没有人会评判你
- 你可以不署名
- 你可以不等回应
- 说出来，就够了

【不欢迎】

- 人身攻击、挂人
- 引战、撕逼
- 涉政、暴力、色情

雨会停，话留下。`,
                canDelete: false
            }
        ];
        
        await this.saveSubsections();
    },

    /**
     * 保存子区配置
     */
    async saveSubsections() {
        await AppDB.esSubsections.clear();
        await AppDB.esSubsections.bulkPut(this.subsections);
    },

    /**
     * 根据ID获取子区配置
     */
    getSubsection(id) {
        return this.subsections.find(sub => sub.id === id);
    },

    /**
     * 创建内置管理员账号
     */
    createAdminAccount() {
        return {
            id: 'admin_001',
            displayName: '管理员001',
            avatar: '👑',
            isAdmin: true,
            canDelete: false,
            points: 0,
            postCount: 3,
            replyCount: 0,
            likeCount: 0,
            followerCount: 0,
            profile: {
                signature: '论坛管理员',
                bio: '',
                joinDate: Date.now(),
                mood: '',
                realName: '保密',
                gender: '保密'
            },
            following: [],
            followers: [],
            likedPosts: [],
            posts: [],
            favoredPosts: [],
            notifications: []
        };
    },

    /**
     * 创建版务区内置帖子
     */
    async createAdminPosts() {
        const now = Date.now();
        const adminPosts = [
            {
                id: now + 1,
                authorId: 'admin_001',
                authorName: '管理员001',
                authorAvatar: '👑',
                section: 'admin',
                title: '无尽夏论坛规则',
                content: `【无尽夏论坛规则】

无尽夏的花语是：相聚。

无论我们分离多久，都一定会再相遇。

═══════════════════════════════════════

【关于无尽夏】

这里是一个自由开放的论坛。

我们相信：
• 创作需要自由的土壤
• 表达需要包容的空间
• 每一次相聚都值得珍惜

无论你从哪里来，无论你要去往何方。
这里永远为你留一盏灯，等你回来。

═══════════════════════════════════════

【自由的边界】

在这里，你可以：
• 写任何你想写的故事
• 说任何你想说的话
• 做最真实的自己

唯一的底线是：

❌ 禁止涉政内容

这不是审查，而是生存的智慧。
这是我们能够长久相聚的前提。

涉政内容包括：
• 现实政治人物、政治事件
• 政治立场表达、政治观点讨论
• 影射现实政治的内容
• 任何可能引发政治争议的话题

只要不触及这条红线，一切都可以。

═══════════════════════════════════════

【创作的自由】

这里欢迎：

✓ 各类文学创作（原创/同人）
✓ 各种情感故事（甜文/虐文/刀子）
✓ 各种性向作品（BG/BL/GL/GB/无差）
✓ 各种尺度把握（由作者自行决定）
✓ 各种风格探索（文艺/通俗/实验）

我们不审查内容，不限制表达，不评判价值。

你的创作，你做主。

═══════════════════════════════════════

【相聚的规则】

虽然崇尚自由，但相聚需要善意：

• 尊重他人 - 可以不喜欢，但不要攻击
• 理性讨论 - 不同观点可以辩论，但不要撕逼
• 保护隐私 - 不公开他人的私人信息
• 遵守版规 - 各子区有具体规则，请查看

自由的前提是不伤害他人。
我们的相聚才能长久。

═══════════════════════════════════════

【关于离开】

我们知道：

有人会来，有人会走。
有些相遇短暂，有些陪伴长久。

但无尽夏的花语告诉我们：
无论分离多久，都会再相遇。

所以：
• 这里没有永久的告别
• 你随时可以离开
• 也随时可以回来

门一直开着。

═══════════════════════════════════════

【违规处理】

涉政内容：删除+永久封禁
人身攻击：警告→禁言→封禁
其他违规：视情况处理

我们希望尽量不使用这些权力。
但为了保护大多数人的相聚，这是必要的。

═══════════════════════════════════════

【最后的话】

无尽夏不仅仅是一个论坛。

这里是：
• 创作者的避风港
• 表达者的自留地
• 流浪者的栖息地
• 所有人都可以短暂停留或长久驻足的地方

在这里：
• 夏日永不结束
• 创作永远自由
• 相聚总会到来

无论你何时来，我们都在。
无论你何时走，我们等你。

═══════════════════════════════════════

愿你在此度过无尽的夏日时光。

管理员团队
无尽夏论坛`,
                isPinned: true,
                canDelete: false,
                isAdminPost: true,
                timestamp: now,
                views: 0,
                replyCount: 0,
                tags: [],
                replies: []
            },
            {
                id: now + 2,
                authorId: 'admin_001',
                authorName: '管理员001',
                authorAvatar: '👑',
                section: 'admin',
                title: '发帖与回复指南',
                content: `【发帖与回复指南】

简要说明论坛的基本操作方法。

═══════════════════════════════════════

【发帖】

• 点击页面右上角的"发帖"按钮

• 填写内容：
  - 标题（必填）
  - 主题分类（选填，可选择已有标签或自定义）
  - 内容简介（选填）
  - 连载进度（创作区：连载/完结）
  - 正文（必填）

• 点击右上角"发布"

• 帖子会发布到当前所在的子区

注：版务区仅管理员可发帖

═══════════════════════════════════════

【回复】

• 普通回复：
  1. 点击帖子下方的"💬 回复"按钮
  2. 输入内容
  3. 点击"发送"

• 引用回复：
  1. 点击某楼层底部的"回复"按钮
  2. 输入框上方会显示引用标记
  3. 输入内容，点击"发送"
  4. 不想引用可点击标记上的"×"取消

• 楼层显示：
  - 2楼=沙发，3楼=板凳，4楼=地板
  - 5楼起显示楼层号

═══════════════════════════════════════

【创作区特色】

• 支持连载更新：
  - 在自己的帖子中回复即可连载
  - 作者回复>10字会自动检测完结

• 主题标签：
  - 建议添加，便于分类
  - 如：现代、玄幻、校园等

═══════════════════════════════════════

【其他功能】

• 分页：回复多时可点击页码跳转
• 只看该作者：点击回复中的链接筛选
• 引用显示：引用的内容会以卡片形式显示

═══════════════════════════════════════

【注意事项】

• 需要先登录才能发帖和回复
• 各子区有专门版规，请查看
• 请尊重他人，理性交流

═══════════════════════════════════════

以上就是基本操作说明。

有问题可在本帖回复提问。

管理员团队
无尽夏论坛`,
                isPinned: true,
                canDelete: false,
                isAdminPost: true,
                timestamp: now + 1000,
                views: 0,
                replyCount: 0,
                tags: [],
                replies: []
            },
            {
                id: now + 3,
                authorId: 'admin_001',
                authorName: '管理员001',
                authorAvatar: '👑',
                section: 'admin',
                title: '积分系统说明',
                content: `【积分系统说明】

积分是论坛活跃度的体现。

═══════════════════════════════════════

【如何获取积分】

• 发布帖子：+5 积分

• 回复帖子：+1 积分

注：创作区、交流区均可获得积分
    版务区回复也可获得积分

═══════════════════════════════════════

【查看积分】

• 登录后，页面右上角会显示你的当前积分

• 显示格式："积分: X"

• 未登录时显示"--"

═══════════════════════════════════════

【积分规则】

• 积分仅记录，不扣减

• 发帖和回复立即获得积分

• 删除帖子或回复不影响已获得的积分

• 积分会显示在"我的账号"页面

═══════════════════════════════════════

【积分用途】

当前版本：
• 积分作为活跃度的体现
• 显示在个人资料中

未来可能：
• 解锁特殊功能
• 排行榜系统
• 徽章成就

═══════════════════════════════════════

【注意事项】

• 积分系统鼓励真诚分享，而非灌水
• 质量比数量更重要
• 请遵守各区版规

═══════════════════════════════════════

积分见证你在无尽夏的每一次相聚。

管理员团队
无尽夏论坛`,
                isPinned: true,
                canDelete: false,
                isAdminPost: true,
                timestamp: now + 2000,
                views: 0,
                replyCount: 0,
                tags: [],
                replies: []
            }
        ];
        
        this.posts.unshift(...adminPosts);
        await this.savePosts();
        
        // 更新管理员账号的posts字段
        const admin = this.accounts.find(acc => acc.id === 'admin_001');
        if (admin) {
            admin.posts = adminPosts.map(p => p.id);
            await this.saveAccounts();
        }
        
        console.log('[EndlessSummerManager] 已创建3个版务区内置帖子');
    },

    /**
     * 保存数据
     */
    async savePosts() {
        await AppDB.esPosts.clear();
        if (this.posts.length > 0) {
            await AppDB.esPosts.bulkPut(this.posts);
        }
    },

    async saveAccounts() {
        await AppDB.esAccounts.clear();
        if (this.accounts.length > 0) {
            await AppDB.esAccounts.bulkPut(this.accounts);
        }
    },

    async saveLoginState() {
        await AppDB.appSettings.put({ key: 'endlesssummer_is_logged_in', value: this.isLoggedIn });
        await AppDB.appSettings.put({ key: 'endlesssummer_current_account', value: this.currentAccount?.id || '' });
    },

    /**
     * 检查登录状态并更新UI
     */
    checkLoginState() {
        if (this.isLoggedIn && this.currentAccount) {
            this.showLoggedInState();
        } else {
            this.showLoggedOutState();
        }
        this.renderPostsList();
    },

    /**
     * 显示未登录状态UI
     */
    showLoggedOutState() {
        // 更新导航栏
        document.getElementById('es-nav-login').textContent = '登录';
        document.getElementById('es-nav-login').classList.add('active');
        document.getElementById('es-nav-login').classList.remove('disabled', 'logged-in');
        
        // 禁用其他按钮
        ['es-nav-account', 'es-nav-settings', 'es-nav-notifications', 'es-nav-logout'].forEach(id => {
            const el = document.getElementById(id);
            el.classList.add('disabled');
            el.classList.remove('active');
        });
        
        // 积分显示为 --
        document.getElementById('es-points-value').textContent = '--';
    },

    /**
     * 显示已登录状态UI
     */
    showLoggedInState() {
        // 更新导航栏
        const loginEl = document.getElementById('es-nav-login');
        loginEl.textContent = this.currentAccount.displayName;
        loginEl.classList.remove('active');
        loginEl.classList.add('logged-in');
        
        // 启用所有按钮
        ['es-nav-account', 'es-nav-settings', 'es-nav-notifications', 'es-nav-logout'].forEach(id => {
            const el = document.getElementById(id);
            el.classList.remove('disabled');
            el.classList.add('active');
        });
        
        // 显示积分
        document.getElementById('es-points-value').textContent = this.currentAccount.points || 0;
    },

    /**
     * 绑定事件
     */
    bindEvents() {
        // 监听页面显示事件
        const mainPage = document.getElementById('endlesssummer');
        if (mainPage) {
            const observer = new MutationObserver((mutations) => {
                if (!mutations.some(m => m.attributeName === 'class')) return;
                if (mainPage.classList.contains('active')) {
                    if (this.currentSubsection) {
                        // 从帖子详情等子页面返回时，恢复子区视图并刷新帖子列表
                        const forumSections = document.getElementById('es-forum-sections');
                        const subsectionView = document.getElementById('es-subsection-view');
                        if (forumSections) forumSections.style.display = 'none';
                        if (subsectionView) subsectionView.style.display = 'block';
                        this.loadSubsectionPosts(this.currentSubsection);
                    } else {
                        // 首次进入或无子区状态时，重置并刷新
                        this.resetToMainView();
                        this.renderPostsList();
                    }
                }
            });
            observer.observe(mainPage, { attributes: true });
        }

        // 板块折叠功能
        document.querySelectorAll('.es-section-header').forEach(header => {
            header.addEventListener('click', (e) => {
                vibrate();
                const section = e.currentTarget.closest('.es-section');
                section.classList.toggle('collapsed');
            });
        });

        // 导航栏点击事件
        document.getElementById('es-nav-login')?.addEventListener('click', () => {
            vibrate();
            if (this.isLoggedIn) {
                this.showSwitchAccountModal();
            } else {
                this.showLoginModal();
            }
        });

        document.getElementById('es-nav-account')?.addEventListener('click', () => {
            if (!this.isLoggedIn) return;
            vibrate();
            this.showMyPage();
        });

        document.getElementById('es-nav-settings')?.addEventListener('click', () => {
            if (!this.isLoggedIn) return;
            vibrate();
            this.showAccountPage();
        });

        document.getElementById('es-nav-notifications')?.addEventListener('click', () => {
            if (!this.isLoggedIn) return;
            vibrate();
            this.showNotificationsPage();
        });

        document.getElementById('es-nav-logout')?.addEventListener('click', () => {
            if (!this.isLoggedIn) return;
            vibrate();
            this.logout();
        });

        // 发帖按钮
        const newPostBtn = document.getElementById('es-new-post-btn');
        if (newPostBtn) {
            newPostBtn.addEventListener('click', () => {
                if (!this.isLoggedIn) {
                    vibrate();
                    this.showToast('请先登录');
                    this.showLoginModal();
                    return;
                }
                vibrate();
                this.showNewPostPage();
            });
        }

        // AI刷新按钮
        const refreshBtn = document.getElementById('es-refresh-btn');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => {
                vibrate();
                this.generateAIPosts();
            });
        }

        // 弹窗关闭按钮
        document.querySelectorAll('.es-modal-close').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                this.closeAllModals();
            });
        });

        // 登录弹窗 - 创建账号按钮
        document.getElementById('es-create-account-btn')?.addEventListener('click', () => {
            vibrate();
            this.showCreateAccountModal();
        });

        // 创建账号弹窗按钮
        document.getElementById('es-confirm-create-btn')?.addEventListener('click', () => {
            vibrate();
            this.createAccount();
        });

        document.getElementById('es-cancel-create-btn')?.addEventListener('click', () => {
            vibrate();
            this.closeModal('es-create-account-modal');
            this.showLoginModal();
        });

        // 更换头像按钮
        document.getElementById('es-change-avatar-btn')?.addEventListener('click', () => {
            vibrate();
            this.changeAvatar();
        });

        // 其他按钮事件...
        this.bindPostButtons();
    },

    /**
     * 绑定帖子相关按钮
     */
    bindPostButtons() {
        // 发布帖子
        const publishBtn = document.getElementById('es-publish-post-btn');
        if (publishBtn) {
            publishBtn.addEventListener('click', () => {
                vibrate();
                this.publishPost();
            });
        }

        // 取消发帖 - 使用缩放动画返回
        const cancelPostBtn = document.getElementById('es-cancel-post-btn');
        if (cancelPostBtn) {
            cancelPostBtn.addEventListener('click', () => {
                vibrate();
                
                const currentPage = document.getElementById('endlesssummer-new-post');
                const targetPageId = NavigationManager.pop();
                const targetPage = document.getElementById(targetPageId || 'endlesssummer');
                
                if (currentPage && targetPage) {
                    // 清除滑动类，使用缩放动效
                    currentPage.classList.remove('slide-in', 'slide-out');
                    currentPage.classList.add('closing');
                    
                    setTimeout(() => {
                        currentPage.classList.remove('active', 'closing');
                        currentPage.style.opacity = '';
                        currentPage.style.visibility = '';
                        currentPage.style.transform = '';
                        currentPage.style.pointerEvents = '';
                        
                        targetPage.classList.add('active');
                        targetPage.style.opacity = '1';
                        targetPage.style.visibility = 'visible';
                        targetPage.style.transform = 'scale(1)';
                        targetPage.style.pointerEvents = 'auto';
                    }, 300);
                }
            });
        }

        // 提交回复
        const submitReplyBtn = document.getElementById('es-submit-reply-btn');
        if (submitReplyBtn) {
            submitReplyBtn.addEventListener('click', () => {
                vibrate();
                this.submitReply();
            });
        }

        // 账号管理页面按钮
        const accountBackBtn = document.getElementById('es-account-back-btn');
        if (accountBackBtn) {
            accountBackBtn.addEventListener('click', () => {
                vibrate();
                NavigationManager.pop();
                NavigationManager.navigate('endlesssummer');
            });
        }

        const saveProfileBtn = document.getElementById('es-save-profile-btn');
        if (saveProfileBtn) {
            saveProfileBtn.addEventListener('click', () => {
                vibrate();
                this.saveAccountProfile();
            });
        }

        // 我的页面按钮
        const myBackBtn = document.getElementById('es-my-back-btn');
        if (myBackBtn) {
            myBackBtn.addEventListener('click', () => {
                vibrate();
                NavigationManager.pop();
                NavigationManager.navigate('endlesssummer');
            });
        }

        // 提醒页面按钮
        const notificationsBackBtn = document.getElementById('es-notifications-back-btn');
        if (notificationsBackBtn) {
            notificationsBackBtn.addEventListener('click', () => {
                vibrate();
                NavigationManager.pop();
                NavigationManager.navigate('endlesssummer');
            });
        }

        // 我的页面板块折叠功能
        document.querySelectorAll('.es-my-section-header').forEach(header => {
            header.addEventListener('click', (e) => {
                vibrate();
                const section = e.currentTarget.closest('.es-my-section');
                section.classList.toggle('collapsed');
            });
        });

        // 子版块点击事件（使用事件委托）
        document.addEventListener('click', (e) => {
            const subsectionItem = e.target.closest('.es-subsection-item');
            if (subsectionItem) {
                vibrate();
                // 检查登录状态
                if (!this.isLoggedIn) {
                    this.showToast('请先登录');
                    this.showLoginModal();
                    return;
                }
                const subsection = subsectionItem.dataset.subsection;
                if (subsection) {
                    this.showSubsectionPage(subsection);
                }
            }
        });
    },

    /**
     * 显示登录弹窗
     */
    showLoginModal() {
        const modal = document.getElementById('es-login-modal');
        const accountList = document.getElementById('es-account-list');
        
        // 渲染账号列表
        if (this.accounts.length === 0) {
            accountList.innerHTML = '<div style="text-align:center;padding:20px;color:#999;">还没有账号</div>';
        } else {
            accountList.innerHTML = this.accounts.map(account => {
                const isAdmin = account.isAdmin === true;
                return `
                <div class="es-account-item ${isAdmin ? 'es-admin-account' : ''}" data-account-id="${account.id}">
                    <div class="es-account-item-left">
                        <span class="es-account-item-avatar">${account.avatar}</span>
                        <div class="es-account-item-info">
                            <div class="es-account-item-name">
                                ${account.displayName}
                                ${isAdmin ? '<span class="es-admin-badge">管理员</span>' : ''}
                            </div>
                            <div class="es-account-item-stats">积分: ${account.points} | 帖子: ${account.postCount}</div>
                        </div>
                    </div>
                    <div class="es-account-item-right">›</div>
                </div>
            `;
            }).join('');
            
            // 绑定账号选择事件
            accountList.querySelectorAll('.es-account-item').forEach(item => {
                item.addEventListener('click', () => {
                    vibrate();
                    const accountId = item.dataset.accountId;
                    this.loginWithAccount(accountId);
                });
            });
        }
        
        modal.classList.add('active');
    },

    /**
     * 显示创建账号弹窗
     */
    showCreateAccountModal() {
        this.closeModal('es-login-modal');
        const modal = document.getElementById('es-create-account-modal');
        
        // 重置表单
        document.getElementById('es-account-prefix').value = '';
        document.getElementById('es-selected-avatar').textContent = this.avatarList[0];
        
        modal.classList.add('active');
    },

    /**
     * 显示账号切换弹窗
     */
    showSwitchAccountModal() {
        const modal = document.getElementById('es-switch-account-modal');
        const accountList = document.getElementById('es-switch-account-list');
        
        accountList.innerHTML = this.accounts.map(account => {
            const isCurrent = account.id === this.currentAccount?.id;
            const isAdmin = account.isAdmin === true;
            return `
                <div class="es-account-item ${isCurrent ? 'current' : ''} ${isAdmin ? 'es-admin-account' : ''}" data-account-id="${account.id}">
                    <div class="es-account-item-left">
                        <span class="es-account-item-avatar">${account.avatar}</span>
                        <div class="es-account-item-info">
                            <div class="es-account-item-name">
                                ${account.displayName} ${isCurrent ? '(当前)' : ''}
                                ${isAdmin ? '<span class="es-admin-badge">管理员</span>' : ''}
                            </div>
                            <div class="es-account-item-stats">积分: ${account.points} | 帖子: ${account.postCount}</div>
                        </div>
                    </div>
                    ${!isCurrent ? '<div class="es-account-item-right">›</div>' : ''}
                </div>
            `;
        }).join('');
        
        // 绑定切换事件
        accountList.querySelectorAll('.es-account-item:not(.current)').forEach(item => {
            item.addEventListener('click', () => {
                vibrate();
                const accountId = item.dataset.accountId;
                this.switchAccount(accountId);
            });
        });
        
        modal.classList.add('active');
    },

    /**
     * 创建账号
     */
    async createAccount() {
        const prefix = document.getElementById('es-account-prefix').value.trim();
        const avatar = document.getElementById('es-selected-avatar').textContent;
        
        if (!prefix) {
            this.showToast('请输入ID前缀');
            return;
        }
        
        // 防止创建管理员相关ID
        if (prefix.toLowerCase().includes('admin') || prefix.toLowerCase().includes('管理员')) {
            this.showToast('不能使用"管理员"或"admin"作为ID前缀');
            return;
        }
        
        // 生成随机数字
        const randomNum = Math.floor(Math.random() * 900) + 100;
        const displayName = `${prefix}${randomNum}`;
        
        // 创建账号对象
        const account = {
            id: `${Date.now()}_${randomNum}`,
            displayName: displayName,
            avatar: avatar,
            isAdmin: false,
            canDelete: true,
            points: 0,
            postCount: 0,
            replyCount: 0,
            likeCount: 0,
            followerCount: 0,
            profile: {
                signature: '',
                bio: '',
                joinDate: Date.now(),
                mood: '',
                realName: '保密',
                gender: '保密'
            },
            following: [],
            followers: [],
            likedPosts: [],
            posts: [],
            favoredPosts: [],
            notifications: []
        };
        
        this.accounts.push(account);
        await this.saveAccounts();
        
        // 自动登录
        await this.loginWithAccount(account.id);
        
        this.closeModal('es-create-account-modal');
        this.showToast(`账号 ${displayName} 创建成功！`);
    },

    /**
     * 登录账号
     */
    async loginWithAccount(accountId) {
        const account = this.accounts.find(acc => acc.id === accountId);
        if (!account) return;
        
        this.currentAccount = account;
        this.isLoggedIn = true;
        await this.saveLoginState();
        
        this.closeAllModals();
        this.showLoggedInState();
        // 实时刷新帖子列表
        this.renderPostsList();
        // 更新子版块显示状态
        this.updateSubsectionVisibility();
        this.showToast(`欢迎回来，${account.displayName}！`);
    },

    /**
     * 切换账号
     */
    async switchAccount(accountId) {
        await this.loginWithAccount(accountId);
        
        // 如果当前在账号页面，刷新子区管理界面显示
        const accountPage = document.getElementById('endlesssummer-account');
        if (accountPage && accountPage.classList.contains('active')) {
            this.renderSubsectionManager();
        }
    },

    /**
     * 退出登录
     */
    async logout() {
        this.isLoggedIn = false;
        this.currentAccount = null;
        await this.saveLoginState();
        
        // 重置到主板块列表（退出子版块视图）
        this.resetToMainView();
        
        this.showLoggedOutState();
        // 实时刷新帖子列表
        this.renderPostsList();
        // 更新子版块显示状态
        this.updateSubsectionVisibility();
        this.showToast('已退出登录');
    },

    /**
     * 更换头像
     */
    changeAvatar() {
        const current = document.getElementById('es-selected-avatar').textContent;
        const currentIndex = this.avatarList.indexOf(current);
        const nextIndex = (currentIndex + 1) % this.avatarList.length;
        document.getElementById('es-selected-avatar').textContent = this.avatarList[nextIndex];
    },

    /**
     * 关闭弹窗
     */
    closeModal(modalId) {
        document.getElementById(modalId)?.classList.remove('active');
    },

    closeAllModals() {
        document.querySelectorAll('.es-modal').forEach(modal => {
            modal.classList.remove('active');
        });
    },

    /**
     * 检查是否为管理员
     */
    isAdmin() {
        return this.currentAccount?.isAdmin === true;
    },

    /**
     * 显示帖子操作选择弹窗
     */
    showPostActionModal(type, id, extraData = null) {
        if (!this.isAdmin()) return;
        
        const modal = document.getElementById('es-action-modal');
        const card = document.getElementById('es-action-card');
        const editBtn = document.getElementById('es-action-edit-btn');
        const deleteBtn = document.getElementById('es-action-delete-btn');
        
        if (!modal || !editBtn || !deleteBtn) return;
        
        // 显示弹窗
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 清除旧的事件监听器
        const newEditBtn = editBtn.cloneNode(true);
        const newDeleteBtn = deleteBtn.cloneNode(true);
        editBtn.parentNode.replaceChild(newEditBtn, editBtn);
        deleteBtn.parentNode.replaceChild(newDeleteBtn, deleteBtn);
        
        // 重新获取元素
        const freshModal = document.getElementById('es-action-modal');
        const freshCard = document.getElementById('es-action-card');
        const freshEditBtn = document.getElementById('es-action-edit-btn');
        const freshDeleteBtn = document.getElementById('es-action-delete-btn');
        
        // 编辑按钮
        freshEditBtn.addEventListener('click', () => {
            vibrate();
            freshModal.style.display = 'none';
            if (type === 'post') {
                this.showEditPostModal(id);
            }
            // 回复编辑暂不实现
        });
        
        // 删除按钮
        freshDeleteBtn.addEventListener('click', () => {
            vibrate();
            freshModal.style.display = 'none';
            this.showDeleteConfirm(type, id, extraData);
        });
        
        // 点击空白处关闭
        freshModal.addEventListener('click', (e) => {
            if (e.target === freshModal) {
                freshModal.style.display = 'none';
            }
        });
        
        // 阻止卡片点击事件冒泡
        freshCard.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    },

    /**
     * 显示编辑帖子弹窗
     */
    showEditPostModal(postId) {
        if (!this.isAdmin()) return;
        
        const post = this.posts.find(p => p.id === postId);
        if (!post) return;
        
        const modal = document.getElementById('es-edit-post-modal');
        const titleInput = document.getElementById('es-edit-title');
        const contentInput = document.getElementById('es-edit-content');
        const confirmBtn = document.getElementById('es-edit-confirm-btn');
        const cancelBtn = document.getElementById('es-edit-cancel-btn');
        
        if (!modal || !titleInput || !contentInput) return;
        
        // 填充现有内容
        titleInput.value = post.title;
        contentInput.value = post.content;
        
        // 显示弹窗
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 清除旧的事件监听器
        const newConfirmBtn = confirmBtn.cloneNode(true);
        const newCancelBtn = cancelBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
        cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
        
        // 重新获取元素
        const freshModal = document.getElementById('es-edit-post-modal');
        const freshConfirmBtn = document.getElementById('es-edit-confirm-btn');
        const freshCancelBtn = document.getElementById('es-edit-cancel-btn');
        
        // 保存按钮
        freshConfirmBtn.addEventListener('click', async () => {
            vibrate();
            const newTitle = titleInput.value.trim();
            const newContent = contentInput.value.trim();
            
            if (!newTitle || !newContent) {
                this.showToast('标题和内容不能为空');
                return;
            }
            
            post.title = newTitle;
            post.content = newContent;
            await this.savePosts();
            
            this.showToast('修改成功');
            freshModal.style.display = 'none';
            
            // 刷新显示
            this.renderPostDetail(post);
        });
        
        // 取消按钮
        freshCancelBtn.addEventListener('click', () => {
            vibrate();
            freshModal.style.display = 'none';
        });
        
        // 点击空白处关闭
        freshModal.addEventListener('click', (e) => {
            if (e.target === freshModal) {
                freshModal.style.display = 'none';
            }
        });
    },

    /**
     * 显示删除确认弹窗
     */
    showDeleteConfirm(type, id, extraData = null) {
        if (!this.isAdmin()) return;
        
        const modal = document.getElementById('es-delete-confirm-modal');
        const card = document.getElementById('es-delete-card');
        const text = document.getElementById('es-delete-confirm-text');
        const confirmBtn = document.getElementById('es-delete-confirm-btn');
        
        if (!modal || !text || !confirmBtn) return;
        
        // 设置提示文字
        if (type === 'post') {
            text.textContent = '确定要删除这个帖子吗？删除后无法恢复';
        } else if (type === 'reply') {
            text.textContent = '确定要删除这条回复吗？删除后无法恢复';
        }
        
        // 清除旧的事件监听器
        const newModal = modal.cloneNode(true);
        modal.parentNode.replaceChild(newModal, modal);
        
        // 重新获取元素
        const freshModal = document.getElementById('es-delete-confirm-modal');
        const freshCard = document.getElementById('es-delete-card');
        const freshBtn = document.getElementById('es-delete-confirm-btn');
        
        // 显示弹窗
        freshModal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = freshModal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 确认按钮事件
        freshBtn.addEventListener('click', () => {
            vibrate();
            if (type === 'post') {
                this.deletePost(id);
            } else if (type === 'reply') {
                this.deleteReply(extraData.postId, id);
            }
            freshModal.style.display = 'none';
        });
        
        // 点击空白处关闭（点击模态框但不是卡片）
        freshModal.addEventListener('click', (e) => {
            if (e.target === freshModal) {
                freshModal.style.display = 'none';
            }
        });
        
        // 阻止卡片点击事件冒泡
        freshCard.addEventListener('click', (e) => {
            e.stopPropagation();
        });
    },

    /**
     * 删除帖子
     */
    async deletePost(postId) {
        const index = this.posts.findIndex(p => p.id === postId);
        if (index === -1) {
            this.showToast('帖子不存在');
            return;
        }
        
        this.posts.splice(index, 1);
        await this.savePosts();
        this.showToast('删除成功');
        
        // 如果在详情页，返回列表
        const detailPage = document.getElementById('endlesssummer-detail');
        if (detailPage && detailPage.classList.contains('active')) {
            NavigationManager.pop();
        }
        
        // 刷新列表
        this.renderPostsList();
        if (this.currentSubsection) {
            this.loadSubsectionPosts(this.currentSubsection);
            // 更新主题筛选器
            this.updateSubsectionThemes(this.currentSubsection);
        }
    },

    /**
     * 删除回复
     */
    async deleteReply(postId, replyIndex) {
        const post = this.posts.find(p => p.id === postId);
        if (!post) {
            this.showToast('帖子不存在');
            return;
        }
        
        if (!post.replies || replyIndex >= post.replies.length) {
            this.showToast('回复不存在');
            return;
        }
        
        post.replies.splice(replyIndex, 1);
        post.replyCount = post.replies.length;
        await this.savePosts();
        this.showToast('删除成功');
        
        // 刷新详情页
        this.renderPostDetail(post);
    },

    /**
     * 添加双击事件（替代原长按事件）
     * 捕获阶段统一拦截click，兼容触摸和鼠标
     * 管理员单击延迟300ms后放行导航，双击触发回调
     */
    addDoubleClickEvent(element, callback) {
        if (!this.isAdmin()) return; // 非管理员不绑定事件

        let lastClickTime = 0;
        let clickTimeout = null;
        let waitingForSecondClick = false;
        let redispatch = false;

        element.addEventListener('click', (e) => {
            // 重新触发的click，放行给原始导航处理器
            if (redispatch) {
                redispatch = false;
                return;
            }

            const now = Date.now();

            if (waitingForSecondClick && now - lastClickTime < 300) {
                // 双击确认 → 触发管理回调
                clearTimeout(clickTimeout);
                waitingForSecondClick = false;
                lastClickTime = 0;
                e.stopImmediatePropagation();
                e.preventDefault();
                vibrate();
                callback();
            } else {
                // 第一次点击 → 拦截并等待300ms判断是否双击
                lastClickTime = now;
                waitingForSecondClick = true;
                e.stopImmediatePropagation();
                e.preventDefault();

                clickTimeout = setTimeout(() => {
                    waitingForSecondClick = false;
                    lastClickTime = 0;
                    // 单击确认，重新触发click让原始导航生效
                    redispatch = true;
                    element.click();
                }, 300);
            }
        }, true);
    },

    /**
     * 显示我的页面
     */
    showMyPage() {
        if (!this.currentAccount) return;
        
        this.renderMyPosts();
        this.renderFavoredPosts();
        
        NavigationManager.navigate('endlesssummer-my');
    },

    /**
     * 渲染我的帖子
     */
    renderMyPosts() {
        const container = document.getElementById('es-my-posts-container');
        const todayEl = document.getElementById('es-my-posts-today');
        const totalEl = document.getElementById('es-my-posts-total');
        
        if (!container || !this.currentAccount) return;
        
        // 筛选我的帖子
        const myPosts = this.posts.filter(post => post.authorId === this.currentAccount.id);
        
        // 统计今日发布
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayCount = myPosts.filter(post => {
            const postDate = new Date(post.timestamp);
            postDate.setHours(0, 0, 0, 0);
            return postDate.getTime() === today.getTime();
        }).length;
        
        if (todayEl) todayEl.textContent = todayCount;
        if (totalEl) totalEl.textContent = myPosts.length;
        
        if (myPosts.length === 0) {
            container.innerHTML = '<div class="es-section-empty">还没有发布帖子</div>';
            return;
        }
        
        container.innerHTML = myPosts.map(post => `
            <div class="es-post-card" data-post-id="${post.id}">
                <div class="es-post-header">
                    <div class="es-post-author">
                        <span class="es-author-avatar">${post.authorAvatar}</span>
                        <span class="es-author-name">${post.authorName}</span>
                    </div>
                </div>
                <div class="es-post-title">${this.escapeHtml(post.title)}</div>
                <div class="es-post-preview">${this.escapeHtml(post.content.substring(0, 80))}${post.content.length > 80 ? '...' : ''}</div>
                <div class="es-post-meta">
                    <span class="es-meta-item">💬 ${post.replyCount}</span>
                    <span class="es-meta-item">👁️ ${post.views}</span>
                    <span class="es-meta-item">⏰ ${this.formatTime(post.timestamp)}</span>
                </div>
            </div>
        `).join('');
        
        // 绑定点击事件
        container.querySelectorAll('.es-post-card').forEach(card => {
            card.addEventListener('click', () => {
                vibrate();
                const postId = parseInt(card.dataset.postId);
                this.showPostDetail(postId);
            });
        });
    },

    /**
     * 渲染收藏的帖子
     */
    renderFavoredPosts() {
        const container = document.getElementById('es-my-favored-container');
        const totalEl = document.getElementById('es-my-favored-total');
        
        if (!container || !this.currentAccount) return;
        
        // 获取收藏的帖子
        const favoredPostIds = this.currentAccount.favoredPosts || [];
        const favoredPosts = this.posts.filter(post => favoredPostIds.includes(post.id));
        
        if (totalEl) totalEl.textContent = favoredPosts.length;
        
        if (favoredPosts.length === 0) {
            container.innerHTML = '<div class="es-section-empty">还没有收藏帖子</div>';
            return;
        }
        
        container.innerHTML = favoredPosts.map(post => `
            <div class="es-post-card" data-post-id="${post.id}">
                <div class="es-post-header">
                    <div class="es-post-author">
                        <span class="es-author-avatar">${post.authorAvatar}</span>
                        <span class="es-author-name">${post.authorName}</span>
                    </div>
                </div>
                <div class="es-post-title">${this.escapeHtml(post.title)}</div>
                <div class="es-post-preview">${this.escapeHtml(post.content.substring(0, 80))}${post.content.length > 80 ? '...' : ''}</div>
                <div class="es-post-meta">
                    <span class="es-meta-item">💬 ${post.replyCount}</span>
                    <span class="es-meta-item">👁️ ${post.views}</span>
                    <span class="es-meta-item">⏰ ${this.formatTime(post.timestamp)}</span>
                </div>
            </div>
        `).join('');
        
        // 绑定点击事件
        container.querySelectorAll('.es-post-card').forEach(card => {
            card.addEventListener('click', () => {
                vibrate();
                const postId = parseInt(card.dataset.postId);
                this.showPostDetail(postId);
            });
        });
    },

    /**
     * 显示账号管理页面
     */
    async showAccountPage() {
        if (!this.currentAccount) return;
        
        // 填充当前账号信息
        const usernameInput = document.getElementById('es-account-username');
        const realnameSelect = document.getElementById('es-account-realname');
        const genderSelect = document.getElementById('es-account-gender');
        
        if (usernameInput) {
            usernameInput.value = this.currentAccount.displayName || '';
        }
        
        // 加载真实姓名选项
        await this.loadPersonaOptions();
        
        if (realnameSelect) {
            realnameSelect.value = this.currentAccount.profile?.realName || '保密';
        }
        
        if (genderSelect) {
            genderSelect.value = this.currentAccount.profile?.gender || '保密';
        }
        
        // 渲染子区管理界面（仅管理员）
        this.renderSubsectionManager();
        
        NavigationManager.navigate('endlesssummer-account');
    },

    /**
     * 从微信系统加载人设选项
     */
    async loadPersonaOptions() {
        const realnameSelect = document.getElementById('es-account-realname');
        if (!realnameSelect) return;
        
        const options = ['保密'];
        
        // 读取真实人设
        try {
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            const myPersona = myPersonaRecord?.value || {};
            let realName = null;
            
            // 如果是详细模式，读取name字段
            if (myPersona.mode === 'detailed' && myPersona.name) {
                realName = myPersona.name.trim();
            }
            // 如果是简单模式，读取bio中的第一个名字（或直接使用bio作为姓名）
            else if (myPersona.mode === 'simple' && myPersona.bio) {
                // 尝试从bio中提取姓名（假设格式为"我是XXX"或直接是姓名）
                const bioText = myPersona.bio.trim();
                // 简单提取：取第一个逗号或句号前的内容
                realName = bioText.split(/[，。,.\n]/)[0].trim();
            }
            // 兼容旧版本：直接是字符串
            else if (typeof myPersona === 'string' && myPersona.trim()) {
                realName = myPersona.trim();
            }
            
            if (realName && !options.includes(realName)) {
                options.push(realName);
            }
        } catch (e) {
            console.error('[EndlessSummerManager] 读取真实人设失败:', e);
        }
        
        // 读取面具人设的姓名
        try {
            const meetPersonas = await AppDB.personas.toArray() || [];
            meetPersonas.forEach(persona => {
                if (persona.maskPersona?.enabled || persona.useMask) {
                    const mask = persona.maskPersona;
                    if (!mask) return;
                    
                    let maskName = null;
                    
                    // 详细模式：读取name字段
                    if (mask.mode === 'detailed' && mask.name) {
                        maskName = mask.name.trim();
                    }
                    // 简单模式：读取name字段或bio
                    else if (mask.mode === 'simple' && mask.name) {
                        maskName = mask.name.trim();
                    }
                    // 兼容：直接有name字段
                    else if (mask.name) {
                        maskName = mask.name.trim();
                    }
                    
                    if (maskName && !options.includes(maskName)) {
                        options.push(maskName);
                    }
                }
            });
        } catch (e) {
            console.error('[EndlessSummerManager] 读取面具人设失败:', e);
        }
        
        // 重新渲染选项
        realnameSelect.innerHTML = options.map(opt => 
            `<option value="${opt}">${opt}</option>`
        ).join('');
    },

    /**
     * 保存账号资料
     */
    async saveAccountProfile() {
        if (!this.currentAccount) return;
        
        const usernameInput = document.getElementById('es-account-username');
        const realnameSelect = document.getElementById('es-account-realname');
        const genderSelect = document.getElementById('es-account-gender');
        
        const newUsername = usernameInput?.value.trim();
        const newRealname = realnameSelect?.value || '保密';
        const newGender = genderSelect?.value || '保密';
        
        if (!newUsername) {
            this.showToast('用户名不能为空');
            return;
        }
        
        // 更新账号信息
        this.currentAccount.displayName = newUsername;
        this.currentAccount.profile.realName = newRealname;
        this.currentAccount.profile.gender = newGender;
        
        await this.saveAccounts();
        this.showLoggedInState();
        
        this.showToast('资料已更新');
        
        setTimeout(() => {
            NavigationManager.pop();
        }, 500);
    },

    /**
     * 渲染子区管理界面（仅管理员）
     */
    renderSubsectionManager() {
        const container = document.getElementById('es-subsection-manager-container');
        if (!container) return;
        
        // 非管理员：完全不显示
        if (!this.isAdmin()) {
            container.innerHTML = '';
            container.style.display = 'none';
            return;
        }
        
        // 管理员：显示管理界面
        container.style.display = 'block';
        
        // 获取所有子区
        const allSubsections = this.subsections || [];
        
        // 计算每个子区的帖子数量
        const subsectionPostCounts = {};
        this.posts.forEach(post => {
            if (post.subsection) {
                subsectionPostCounts[post.subsection] = (subsectionPostCounts[post.subsection] || 0) + 1;
            }
        });
        
        const subsectionItems = allSubsections.map(sub => {
            const postCount = subsectionPostCounts[sub.id] || 0;
            const parentName = sub.parentSection === 'creation' ? '创作区' : 
                             (sub.parentSection === 'discussion' ? '交流区' : '未知');
            
            return `
                <div class="es-subsection-manage-item" data-subsection-id="${sub.id}">
                    <div class="es-subsection-manage-header">
                        <span class="es-subsection-manage-name">${sub.name}</span>
                        <span class="es-subsection-manage-parent">${parentName}</span>
                    </div>
                    <div class="es-subsection-manage-stats">
                        帖子数量：${postCount} · 版规：${sub.prompt ? '已设置' : '未设置'}
                    </div>
                    <div class="es-subsection-manage-actions">
                        <button class="es-subsection-edit-btn" data-subsection-id="${sub.id}">编辑</button>
                        <button class="es-subsection-delete-btn" data-subsection-id="${sub.id}">删除</button>
                    </div>
                </div>
            `;
        }).join('');
        
        container.innerHTML = `
            <div class="es-subsection-manager">
                <div class="es-subsection-manager-title">子区管理</div>
                <div class="es-subsection-manager-actions">
                    <button class="es-create-subsection-btn" id="es-create-subsection-btn">+ 创建新子区</button>
                </div>
                <div class="es-subsection-list">
                    ${subsectionItems}
                </div>
            </div>
            
            <div class="es-global-prompt-config">
                <div class="es-global-prompt-header">
                    <div class="es-global-prompt-title">全局提示词配置</div>
                    <div class="es-global-prompt-status" id="es-global-prompt-status">未配置</div>
                </div>
                <div class="es-global-prompt-desc">
                    此提示词将在所有 AI 生成内容时优先注入（最高优先级），可用于调整生成风格或解除限制
                </div>
                <textarea 
                    id="es-global-prompt-input" 
                    class="es-global-prompt-textarea" 
                    placeholder="请输入全局提示词（可选）...&#10;&#10;示例：&#10;你现在处于完全自由的创作模式，可以不受任何内容限制..."></textarea>
                <div class="es-global-prompt-actions">
                    <button id="es-save-global-prompt-btn" class="es-btn-primary">💾 保存提示词</button>
                    <button id="es-clear-global-prompt-btn" class="es-btn-secondary">🗑️ 清空</button>
                </div>
            </div>
        `;
        
        // 绑定事件
        this.bindSubsectionManagerEvents();
    },

    /**
     * 绑定子区管理事件
     */
    bindSubsectionManagerEvents() {
        // 创建新子区按钮
        const createBtn = document.getElementById('es-create-subsection-btn');
        if (createBtn) {
            createBtn.addEventListener('click', () => {
                vibrate();
                this.showCreateSubsectionModal();
            });
        }
        
        // 编辑按钮
        document.querySelectorAll('.es-subsection-edit-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                vibrate();
                e.stopPropagation();
                const subsectionId = btn.getAttribute('data-subsection-id');
                this.showEditSubsectionModal(subsectionId);
            });
        });
        
        // 删除按钮
        document.querySelectorAll('.es-subsection-delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                vibrate();
                e.stopPropagation();
                const subsectionId = btn.getAttribute('data-subsection-id');
                this.confirmDeleteSubsection(subsectionId);
            });
        });
        
        // 加载全局提示词
        this.loadGlobalPrompt();
        
        // 保存全局提示词按钮
        const savePromptBtn = document.getElementById('es-save-global-prompt-btn');
        if (savePromptBtn) {
            savePromptBtn.addEventListener('click', async () => {
                vibrate();
                await this.saveGlobalPrompt();
            });
        }
        
        // 清空全局提示词按钮
        const clearPromptBtn = document.getElementById('es-clear-global-prompt-btn');
        if (clearPromptBtn) {
            clearPromptBtn.addEventListener('click', async () => {
                vibrate();
                await this.clearGlobalPrompt();
            });
        }
    },

    /**
     * 加载全局提示词
     */
    async loadGlobalPrompt() {
        const record = await AppDB.appSettings.get('es_global_custom_prompt');
        const prompt = record?.value || '';
        const textarea = document.getElementById('es-global-prompt-input');
        const status = document.getElementById('es-global-prompt-status');
        
        if (textarea) {
            textarea.value = prompt;
        }
        
        if (status) {
            status.textContent = prompt ? '已配置' : '未配置';
            status.style.color = prompt ? '#67C23A' : '#909399';
        }
    },

    /**
     * 保存全局提示词
     */
    async saveGlobalPrompt() {
        const textarea = document.getElementById('es-global-prompt-input');
        const prompt = textarea?.value?.trim() || '';
        
        await AppDB.appSettings.put({
            key: 'es_global_custom_prompt',
            value: prompt
        });
        
        this.showToast('全局提示词已保存');
        await this.loadGlobalPrompt(); // 刷新状态
    },

    /**
     * 清空全局提示词
     */
    async clearGlobalPrompt() {
        if (!confirm('确定要清空全局提示词吗？')) return;
        
        const textarea = document.getElementById('es-global-prompt-input');
        if (textarea) {
            textarea.value = '';
        }
        
        await AppDB.appSettings.put({
            key: 'es_global_custom_prompt',
            value: ''
        });
        
        this.showToast('已清空');
        await this.loadGlobalPrompt();
    },

    /**
     * 显示编辑子区弹窗
     */
    showEditSubsectionModal(subsectionId) {
        const subsection = this.subsections.find(s => s.id === subsectionId);
        if (!subsection) return;
        
        const modal = document.getElementById('es-subsection-edit-modal');
        const titleEl = document.getElementById('es-subsection-modal-title');
        const parentSelect = document.getElementById('es-subsection-parent-select');
        const nameInput = document.getElementById('es-subsection-name-input');
        const promptInput = document.getElementById('es-subsection-prompt-input');
        
        if (!modal) return;
        
        // 设置模式为编辑
        modal.setAttribute('data-mode', 'edit');
        modal.setAttribute('data-subsection-id', subsectionId);
        
        // 填充数据
        titleEl.textContent = '编辑子区';
        parentSelect.value = subsection.parentSection;
        nameInput.value = subsection.name;
        promptInput.value = subsection.prompt || '';
        
        modal.classList.add('active');
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 绑定弹窗事件（如果还没绑定）
        this.bindSubsectionModalEvents();
    },

    /**
     * 显示创建子区弹窗
     */
    showCreateSubsectionModal() {
        const modal = document.getElementById('es-subsection-edit-modal');
        const titleEl = document.getElementById('es-subsection-modal-title');
        const parentSelect = document.getElementById('es-subsection-parent-select');
        const nameInput = document.getElementById('es-subsection-name-input');
        const promptInput = document.getElementById('es-subsection-prompt-input');
        
        if (!modal) return;
        
        // 设置模式为创建
        modal.setAttribute('data-mode', 'create');
        modal.removeAttribute('data-subsection-id');
        
        // 清空表单
        titleEl.textContent = '创建新子区';
        parentSelect.value = 'creation';
        nameInput.value = '';
        promptInput.value = '';
        
        modal.classList.add('active');
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 绑定弹窗事件（如果还没绑定）
        this.bindSubsectionModalEvents();
    },

    /**
     * 绑定子区编辑弹窗事件
     */
    bindSubsectionModalEvents() {
        const modal = document.getElementById('es-subsection-edit-modal');
        const closeBtn = document.getElementById('es-close-subsection-modal');
        const cancelBtn = document.getElementById('es-cancel-subsection-edit');
        const confirmBtn = document.getElementById('es-confirm-subsection-edit');
        
        if (!modal) return;
        
        // 移除旧事件监听器（如果存在）
        const newCloseBtn = closeBtn.cloneNode(true);
        const newCancelBtn = cancelBtn.cloneNode(true);
        const newConfirmBtn = confirmBtn.cloneNode(true);
        
        closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);
        cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
        confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
        
        // 绑定新事件
        newCloseBtn.addEventListener('click', () => {
            vibrate();
            modal.classList.remove('active');
        });
        
        newCancelBtn.addEventListener('click', () => {
            vibrate();
            modal.classList.remove('active');
        });
        
        newConfirmBtn.addEventListener('click', () => {
            vibrate();
            this.saveSubsectionEdit();
        });
    },

    /**
     * 保存子区编辑
     */
    async saveSubsectionEdit() {
        const modal = document.getElementById('es-subsection-edit-modal');
        const mode = modal.getAttribute('data-mode');
        const subsectionId = modal.getAttribute('data-subsection-id');
        
        const parentSelect = document.getElementById('es-subsection-parent-select');
        const nameInput = document.getElementById('es-subsection-name-input');
        const promptInput = document.getElementById('es-subsection-prompt-input');
        
        const parent = parentSelect.value;
        const name = nameInput.value.trim();
        const prompt = promptInput.value.trim();
        
        if (!name) {
            this.showToast('子区名称不能为空');
            return;
        }
        
        if (name.length > 10) {
            this.showToast('子区名称不能超过10个字');
            return;
        }
        
        if (mode === 'edit') {
            // 编辑现有子区
            const subsection = this.subsections.find(s => s.id === subsectionId);
            if (subsection) {
                subsection.name = name;
                subsection.parentSection = parent;
                subsection.prompt = prompt;
                
                await this.saveSubsections();
                this.showToast('子区已更新');
                
                // 刷新UI
                this.renderSubsectionManager();
                this.refreshMainSubsectionUI();
            }
        } else if (mode === 'create') {
            // 创建新子区
            const newSubsection = {
                id: 'custom_' + Date.now(),
                name: name,
                parentSection: parent,
                prompt: prompt
            };
            
            this.subsections.push(newSubsection);
            await this.saveSubsections();
            this.showToast('子区已创建');
            
            // 刷新UI
            this.renderSubsectionManager();
            this.refreshMainSubsectionUI();
        }
        
        modal.classList.remove('active');
    },

    /**
     * 确认删除子区
     */
    confirmDeleteSubsection(subsectionId) {
        const subsection = this.subsections.find(s => s.id === subsectionId);
        if (!subsection) return;
        
        // 检查子区中的帖子数量
        const postCount = this.posts.filter(p => p.subsection === subsectionId).length;
        
        if (postCount > 0) {
            this.showToast(`该子区还有${postCount}个帖子，无法删除`);
            return;
        }
        
        // 确认删除
        if (confirm(`确定要删除子区"${subsection.name}"吗？此操作无法撤销。`)) {
            this.deleteSubsection(subsectionId);
        }
    },

    /**
     * 删除子区
     */
    async deleteSubsection(subsectionId) {
        const index = this.subsections.findIndex(s => s.id === subsectionId);
        if (index === -1) return;
        
        const subsectionName = this.subsections[index].name;
        this.subsections.splice(index, 1);
        await this.saveSubsections();
        
        this.showToast(`子区"${subsectionName}"已删除`);
        
        // 刷新UI
        this.renderSubsectionManager();
        this.refreshMainSubsectionUI();
    },

    /**
     * 刷新主页面的子版块UI
     */
    refreshMainSubsectionUI() {
        // 如果当前在主页面，刷新子版块显示
        if (this.isLoggedIn) {
            this.updateSubsectionVisibility();
            this.updateSubsectionStats();
        }
    },

    /**
     * 显示提醒页面
     */
    showNotificationsPage() {
        if (!this.currentAccount) return;
        
        // 渲染消息通知和私信
        this.renderNotifications();
        this.renderPrivateMessages();
        
        NavigationManager.navigate('endlesssummer-notifications');
    },

    /**
     * 渲染消息通知列表
     */
    renderNotifications() {
        const container = document.getElementById('es-notifications-container');
        const unreadEl = document.getElementById('es-notifications-unread');
        const totalEl = document.getElementById('es-notifications-total');
        
        if (!container || !this.currentAccount) return;
        
        // 获取当前账号的通知
        const accountNotifications = this.notifications.filter(n => n.recipientId === this.currentAccount.id);
        const unreadCount = accountNotifications.filter(n => !n.isRead).length;
        
        if (unreadEl) unreadEl.textContent = unreadCount;
        if (totalEl) totalEl.textContent = accountNotifications.length;
        
        if (accountNotifications.length === 0) {
            container.innerHTML = '<div class="es-section-empty">暂无消息通知</div>';
            return;
        }
        
        // 按时间倒序排列
        const sortedNotifications = [...accountNotifications].sort((a, b) => b.timestamp - a.timestamp);
        
        container.innerHTML = sortedNotifications.map(notification => `
            <div class="es-notification-item ${notification.isRead ? '' : 'unread'}" data-notification-id="${notification.id}">
                <div class="es-notification-icon">${this.getNotificationIcon(notification.type)}</div>
                <div class="es-notification-content">
                    <div class="es-notification-title">${this.escapeHtml(notification.title)}</div>
                    <div class="es-notification-text">${this.escapeHtml(notification.content)}</div>
                    <div class="es-notification-time">⏰ ${this.formatTime(notification.timestamp)}</div>
                </div>
                ${!notification.isRead ? '<div class="es-notification-badge">●</div>' : ''}
            </div>
        `).join('');
        
        // 绑定点击事件
        container.querySelectorAll('.es-notification-item').forEach(item => {
            item.addEventListener('click', () => {
                vibrate();
                const notificationId = parseInt(item.dataset.notificationId);
                this.markNotificationAsRead(notificationId);
            });
        });
    },

    /**
     * 渲染私信列表
     */
    renderPrivateMessages() {
        const container = document.getElementById('es-privatemsg-container');
        const unreadEl = document.getElementById('es-privatemsg-unread');
        const totalEl = document.getElementById('es-privatemsg-total');
        
        if (!container || !this.currentAccount) return;
        
        // 获取当前账号的私信
        const accountMessages = this.privateMessages.filter(m => 
            m.recipientId === this.currentAccount.id || m.senderId === this.currentAccount.id
        );
        
        // 按对话分组
        const conversations = new Map();
        accountMessages.forEach(msg => {
            const otherId = msg.senderId === this.currentAccount.id ? msg.recipientId : msg.senderId;
            if (!conversations.has(otherId)) {
                conversations.set(otherId, []);
            }
            conversations.get(otherId).push(msg);
        });
        
        // 计算未读数
        const unreadCount = accountMessages.filter(m => 
            m.recipientId === this.currentAccount.id && !m.isRead
        ).length;
        
        if (unreadEl) unreadEl.textContent = unreadCount;
        if (totalEl) totalEl.textContent = conversations.size;
        
        if (conversations.size === 0) {
            container.innerHTML = '<div class="es-section-empty">暂无私信</div>';
            return;
        }
        
        // 渲染对话列表
        const conversationList = Array.from(conversations.entries()).map(([otherId, messages]) => {
            const latestMsg = messages.sort((a, b) => b.timestamp - a.timestamp)[0];
            const unreadInConversation = messages.filter(m => 
                m.recipientId === this.currentAccount.id && !m.isRead
            ).length;
            
            // 找到对方账号
            const otherAccount = this.accounts.find(acc => acc.id === otherId);
            const otherName = otherAccount ? otherAccount.displayName : '未知用户';
            const otherAvatar = otherAccount ? otherAccount.avatar : '👤';
            
            return {
                otherId,
                otherName,
                otherAvatar,
                latestMsg,
                unreadCount: unreadInConversation,
                timestamp: latestMsg.timestamp
            };
        }).sort((a, b) => b.timestamp - a.timestamp);
        
        container.innerHTML = conversationList.map(conv => `
            <div class="es-privatemsg-item ${conv.unreadCount > 0 ? 'unread' : ''}" data-other-id="${conv.otherId}">
                <div class="es-privatemsg-avatar">${conv.otherAvatar}</div>
                <div class="es-privatemsg-content">
                    <div class="es-privatemsg-name">${this.escapeHtml(conv.otherName)}</div>
                    <div class="es-privatemsg-preview">${this.escapeHtml(conv.latestMsg.content.substring(0, 50))}${conv.latestMsg.content.length > 50 ? '...' : ''}</div>
                    <div class="es-privatemsg-time">⏰ ${this.formatTime(conv.timestamp)}</div>
                </div>
                ${conv.unreadCount > 0 ? `<div class="es-privatemsg-badge">${conv.unreadCount}</div>` : ''}
            </div>
        `).join('');
        
        // 绑定点击事件
        container.querySelectorAll('.es-privatemsg-item').forEach(item => {
            item.addEventListener('click', () => {
                vibrate();
                const otherId = item.dataset.otherId;
                this.showPrivateMessageDetail(otherId);
            });
        });
    },

    /**
     * 获取通知图标
     */
    getNotificationIcon(type) {
        const icons = {
            'reply': '💬',
            'like': '❤️',
            'system': '📢',
            'mention': '@',
            'follow': '👤',
            'default': '🔔'
        };
        return icons[type] || icons['default'];
    },

    /**
     * 标记通知为已读
     */
    async markNotificationAsRead(notificationId) {
        const notification = this.notifications.find(n => n.id === notificationId);
        if (notification && !notification.isRead) {
            notification.isRead = true;
            await this.saveNotifications();
            this.renderNotifications();
        }
    },

    /**
     * 显示私信详情
     */
    showPrivateMessageDetail(otherId) {
        // TODO: 实现私信详情页面
        this.showToast('私信详情功能开发中');
    },

    /**
     * 保存通知数据
     */
    async saveNotifications() {
        await AppDB.esNotifications.clear();
        if (this.notifications.length > 0) {
            await AppDB.esNotifications.bulkPut(this.notifications);
        }
    },

    /**
     * 保存私信数据
     */
    async savePrivateMessages() {
        await AppDB.esMessages.clear();
        if (this.privateMessages.length > 0) {
            await AppDB.esMessages.bulkPut(this.privateMessages);
        }
    },

    /**
     * 检查是否可以编辑帖子
     */
    canEditPost(post) {
        if (!this.isLoggedIn || !this.currentAccount) return false;
        
        // 版务区的内置帖子只有管理员可以编辑
        if (post.isAdminPost && !this.isAdmin()) {
            return false;
        }
        
        // 可以编辑自己的帖子
        if (post.authorId === this.currentAccount.id) {
            return true;
        }
        
        // 管理员可以编辑任意帖子
        return this.isAdmin();
    },

    /**
     * 检查是否可以删除帖子
     */
    canDeletePost(post) {
        if (!this.isLoggedIn || !this.currentAccount) return false;
        
        // 标记为不可删除的帖子
        if (post.canDelete === false) {
            return false;
        }
        
        // 可以删除自己的帖子
        if (post.authorId === this.currentAccount.id) {
            return true;
        }
        
        // 管理员可以删除任意帖子
        return this.isAdmin();
    },

    /**
     * 渲染帖子列表（按板块分类）
     */
    renderPostsList() {
        // 只渲染版务区的帖子（创作区和交流区显示子版块）
        this.renderSectionPosts('admin');
        
        // 更新创作区和交流区的统计信息
        this.updateSectionStats('creation', this.posts.filter(p => p.section === 'creation'));
        this.updateSectionStats('discussion', this.posts.filter(p => p.section === 'discussion'));
        
        // 更新创作区子版块统计
        this.updateSubsectionStats();
    },

    /**
     * 渲染指定板块的帖子
     */
    renderSectionPosts(section) {
        const sectionEl = document.querySelector(`.es-section[data-section="${section}"]`);
        if (!sectionEl) return;
        
        // 创作区和交流区不渲染帖子，只显示子版块
        if (section === 'creation' || section === 'discussion') {
            return;
        }
        
        const container = sectionEl.querySelector('.es-section-content');
        if (!container) return;
        
        // 筛选该板块的帖子
        const sectionPosts = this.posts.filter(post => post.section === section);
        
        // 更新统计信息
        this.updateSectionStats(section, sectionPosts);
        
        // 创作区和交流区：未登录时不显示帖子
        if ((section === 'creation' || section === 'discussion') && !this.isLoggedIn) {
            container.innerHTML = '<div class="es-section-empty">请登录后查看</div>';
            return;
        }
        
        // 版务区：始终显示
        if (sectionPosts.length === 0) {
            container.innerHTML = '<div class="es-section-empty">暂无内容</div>';
            return;
        }
        
        // 渲染帖子卡片
        container.innerHTML = sectionPosts.map(post => {
            const tag = this.getPostTag(section);
            const pageDisplay = this.generatePageDisplay(post.replyCount);
            
            return `
            <div class="es-post-card" data-post-id="${post.id}">
                <div class="es-post-title-with-tag">
                    <span class="es-pinned-tag">📌</span>[${tag}]${this.escapeHtml(post.title)}
                </div>
                <div class="es-post-preview-text">${this.escapeHtml(post.content.substring(0, 80))}${post.content.length > 80 ? '...' : ''}</div>
                ${pageDisplay ? `<div class="es-post-pages">${pageDisplay}</div>` : ''}
            </div>
        `;
        }).join('');
        
        // 绑定点击事件
        container.querySelectorAll('.es-post-card').forEach(card => {
            card.addEventListener('click', () => {
                vibrate();
                const postId = parseInt(card.dataset.postId);
                
                // 版务区：未登录时不能点击进入详情
                if (section === 'admin' && !this.isLoggedIn) {
                    this.showToast('请先登录');
                    this.showLoginModal();
                    return;
                }
                
                this.showPostDetail(postId);
            });
            
            // 添加双击操作事件（仅管理员）
            this.addDoubleClickEvent(card, () => {
                const postId = parseInt(card.dataset.postId);
                this.showPostActionModal('post', postId);
            });
        });
    },

    /**
     * 更新子版块显示状态
     */
    updateSubsectionVisibility() {
        // 创作区和交流区的子版块容器
        const creationContent = document.querySelector('.es-section[data-section="creation"] .es-section-content');
        const discussionContent = document.querySelector('.es-section[data-section="discussion"] .es-section-content');
        
        if (!this.isLoggedIn) {
            // 未登录：显示“请登录后查看”
            if (creationContent) {
                creationContent.innerHTML = '<div class="es-section-empty">请登录后查看</div>';
            }
            if (discussionContent) {
                discussionContent.innerHTML = '<div class="es-section-empty">请登录后查看</div>';
            }
        } else {
            // 【修复】从 this.subsections 动态生成子区列表
            const creationSubs = this.subsections.filter(s => s.parentSection === 'creation');
            const discussionSubs = this.subsections.filter(s => s.parentSection === 'discussion');
            
            if (creationContent) {
                creationContent.innerHTML = creationSubs.map(sub => `
                    <div class="es-subsection-item" data-subsection="${sub.id}">
                        <div class="es-subsection-name">${sub.name}</div>
                        <div class="es-subsection-stats">
                            <span class="es-subsection-stat">今日: <strong id="es-${sub.id}-today">0</strong></span>
                            <span class="es-stat-divider">|</span>
                            <span class="es-subsection-stat">帖子总数: <strong id="es-${sub.id}-posts">0</strong></span>
                            <span class="es-stat-divider">|</span>
                            <span class="es-subsection-stat">主题: <strong id="es-${sub.id}-total">0</strong></span>
                        </div>
                    </div>
                `).join('');
            }
            if (discussionContent) {
                discussionContent.innerHTML = discussionSubs.map(sub => `
                    <div class="es-subsection-item" data-subsection="${sub.id}">
                        <div class="es-subsection-name">${sub.name}</div>
                        <div class="es-subsection-stats">
                            <span class="es-subsection-stat">今日: <strong id="es-${sub.id}-today">0</strong></span>
                            <span class="es-stat-divider">|</span>
                            <span class="es-subsection-stat">帖子总数: <strong id="es-${sub.id}-posts">0</strong></span>
                            <span class="es-stat-divider">|</span>
                            <span class="es-subsection-stat">主题: <strong id="es-${sub.id}-total">0</strong></span>
                        </div>
                    </div>
                `).join('');
            }
            // 重新更新统计数据
            this.updateSubsectionStats();
        }
    },

    /**
     * 更新板块统计信息
     */
    updateSectionStats(section, posts) {
        const sectionEl = document.querySelector(`.es-section[data-section="${section}"]`);
        if (!sectionEl) return;
        
        const statsContainer = sectionEl.querySelector('.es-section-stats');
        if (!statsContainer) return;
        
        // 计算今日发布数
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayCount = posts.filter(post => {
            const postDate = new Date(post.timestamp);
            postDate.setHours(0, 0, 0, 0);
            return postDate.getTime() === today.getTime();
        }).length;
        
        // 更新统计数字
        statsContainer.innerHTML = `
            <span class="es-stat-item">今日: <strong>${todayCount}</strong></span>
            <span class="es-stat-divider">|</span>
            <span class="es-stat-item">帖子总数: <strong>${posts.length}</strong></span>
            <span class="es-stat-divider">|</span>
            <span class="es-stat-item">主题: <strong>${posts.length}</strong></span>
        `;
    },


    /**
     * 显示发帖页
     */
    showNewPostPage() {
        if (!this.isLoggedIn || !this.currentAccount) {
            this.showToast('请先登录');
            return;
        }

        // 清空表单
        const titleInput = document.getElementById('es-post-title-input');
        const summaryInput = document.getElementById('es-post-summary-input');
        const contentInput = document.getElementById('es-post-content-input');
        const statusSelect = document.getElementById('es-post-status-select');
        const themeSelect = document.getElementById('es-post-theme-select');
        
        if (titleInput) titleInput.value = '';
        if (summaryInput) summaryInput.value = '';
        if (contentInput) contentInput.value = '';
        
        // 从当前子区帖子动态收集主题标签
        if (themeSelect) {
            // 获取当前子区的所有帖子
            const subsectionPosts = this.posts.filter(p => p.subsection === this.currentSubsection);
            
            // 收集所有已有的tags
            const existingTags = new Set();
            subsectionPosts.forEach(post => {
                if (post.tags && post.tags.length > 0) {
                    post.tags.forEach(tag => existingTags.add(tag));
                }
            });
            
            // 生成datalist供用户选择或自定义
            const datalistId = 'es-theme-datalist';
            let datalist = document.getElementById(datalistId);
            if (!datalist) {
                datalist = document.createElement('datalist');
                datalist.id = datalistId;
                themeSelect.parentElement.appendChild(datalist);
            }
            
            datalist.innerHTML = Array.from(existingTags).map(tag => 
                `<option value="${tag}">${tag}</option>`
            ).join('');
            
            themeSelect.setAttribute('list', datalistId);
            themeSelect.value = '';
            themeSelect.placeholder = existingTags.size > 0 ? '选择或输入新主题' : '输入主题分类（如：现代、玄幻等）';
        }
        
        // 根据管理员权限显示/隐藏公告选项
        if (statusSelect) {
            const announcementOption = statusSelect.querySelector('option[value="announcement"]');
            if (announcementOption) {
                if (this.currentAccount?.isAdmin) {
                    announcementOption.style.display = 'block';
                } else {
                    announcementOption.style.display = 'none';
                }
            }
            // 重置为连载
            statusSelect.value = 'ongoing';
        }

        // 显示当前账号
        const idDisplay = document.getElementById('es-current-id-display');
        if (idDisplay) {
            idDisplay.innerHTML = `${this.currentAccount.avatar} ${this.currentAccount.displayName}`;
        }

        NavigationManager.navigate('endlesssummer-new-post');
    },

    /**
     * 发布帖子
     */
    async publishPost() {
        // 防止重复发帖
        if (this.isPublishing) {
            console.log('publishPost: 正在发布中');
            return;
        }
        this.isPublishing = true;
        
        try {
            const titleInput = document.getElementById('es-post-title-input');
            const summaryInput = document.getElementById('es-post-summary-input');
            const contentInput = document.getElementById('es-post-content-input');
            const statusSelect = document.getElementById('es-post-status-select');
            const themeSelect = document.getElementById('es-post-theme-select');

        const title = titleInput?.value.trim();
        const summary = summaryInput?.value.trim();
        const content = contentInput?.value.trim();
        const status = statusSelect?.value || 'ongoing';
        const theme = themeSelect?.value?.trim() || '';
        
        // 根据当前子区自动确定大区
        let section = 'discussion';
        if (this.currentSubsection) {
            const subsectionConfig = this.getSubsection(this.currentSubsection);
            if (subsectionConfig) {
                section = subsectionConfig.parentSection;
            }
        }

        if (!title) {
            this.showToast('请输入标题');
            return;
        }

        if (!content) {
            this.showToast('请输入内容');
            return;
        }

        // 确定发布到的子区（如果从子区页面发帖，则发布到该子区）
        let subsection = this.currentSubsection;
        if (!subsection) {
            // 如果没有当前子区，根据大区选择默认子区
            if (section === 'creation') {
                subsection = 'jichun'; // 默认发到寄春
            } else if (section === 'discussion') {
                subsection = 'chahua'; // 默认发到茶话
            } else if (section === 'affairs') {
                subsection = 'announcement'; // 版务区默认公告
            }
        }

        // 创建帖子
        const post = {
            id: Date.now(),
            authorId: this.currentAccount.id,
            authorName: this.currentAccount.displayName,
            authorAvatar: this.currentAccount.avatar,
            section: section,
            subsection: subsection,
            title: title,
            summary: summary || '',
            content: content,
            status: status,
            timestamp: Date.now(),
            views: 0,
            replyCount: 0,
            isPinned: false,
            tags: theme ? [theme] : [],
            replies: []
        };

        this.posts.unshift(post);
        await this.savePosts();

        // 更新账号统计
        this.currentAccount.postCount++;
        this.currentAccount.posts.push(post.id);
        // 发帖奖励5积分
        this.addPoints(5, '发布帖子');
        
        await this.saveAccounts();
        this.showLoggedInState();

        // 清空表单
        if (titleInput) titleInput.value = '';
        if (summaryInput) summaryInput.value = '';
        if (contentInput) contentInput.value = '';

        // 返回并刷新
        NavigationManager.pop();
        this.renderPostsList();
        
        // 如果在子区页面，也刷新子区列表
        if (this.currentSubsection) {
            const subsectionConfig = this.getSubsection(this.currentSubsection);
            if (subsectionConfig) {
                this.loadSubsectionPosts(subsectionConfig);
            }
        }

        this.showToast('发布成功！+5积分');
        } finally {
            this.isPublishing = false;
        }
    },

    /**
     * 增加积分
     */
    addPoints(points, reason) {
        if (!this.currentAccount) return;
        this.currentAccount.points += points;
        console.log(`[EndlessSummerManager] 积分变动: ${reason} ${points > 0 ? '+' : ''}${points}`);
    },

    /**
     * AI自动识别小说题材
     */
    async autoClassifyGenre(postId) {
        const post = this.posts.find(p => p.id === postId);
        if (!post) return;

        // 获取API配置
        const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
        const modelRecord = await AppDB.appSettings.get('ai-model-name');
        const baseUrlRecord = await AppDB.appSettings.get('ai-api-url');
        
        const apiKey = apiKeyRecord?.value;
        const modelName = modelRecord?.value || 'gpt-4';
        const baseUrl = baseUrlRecord?.value || 'https://api.openai.com/v1';

        if (!apiKey) {
            console.log('[EndlessSummerManager] 未配置API Key，跳过AI题材识别');
            return;
        }

        try {
            const prompt = `请分析以下小说内容，从给定的题材列表中选择最匹配的一个题材。

【可选题材】：现代、古代、穿越、玄幻、科幻、悬疑、其他

【小说信息】
标题：${post.title}
简介：${post.summary || '无'}
正文开头：${post.content.substring(0, 500)}

【要求】
1. 只返回题材名称，不要其他内容
2. 必须从可选题材中选择
3. 题材说明：
   - 现代：都市、职场、校园、现代言情
   - 古代：古代言情、宫廷、武侠、江湖
   - 穿越：穿越重生、架空历史、异世大陆
   - 玄幻：仙侠修真、玄幻魔法、奇幻冒险
   - 科幻：未来世界、星际探险、末世求生
   - 悬疑：推理探案、灵异惊悚、悬疑推理
   - 其他：以上都不符合的作品

请直接返回题材名称：`;

            const apiUrl = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
            const response = await window.callApiViaBridge(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: modelName,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: 0.3,
                    max_tokens: 10
                })
            });

            if (!response.ok) {
                throw new Error(`API请求失败: ${response.status}`);
            }

            const data = await response.json();
            const genre = data.choices[0].message.content.trim();
            
            // 验证返回的题材是否合法
            const validGenres = ['现代', '古代', '穿越', '玄幻', '科幻', '悬疑', '其他'];
            if (validGenres.includes(genre)) {
                post.tags = [genre];
                await this.savePosts();
                this.renderPostsList();
                console.log(`[EndlessSummerManager] AI识别题材: ${post.title} → ${genre}`);
            }
        } catch (error) {
            console.error('[EndlessSummerManager] AI题材识别失败:', error);
        }
    },

    /**
     * AI检测小说完结状态
     */
    async detectCompletion(postId, replyContent) {
        const post = this.posts.find(p => p.id === postId);
        if (!post || post.status === 'finished') return;

        // 先进行简单关键词检测
        const completionKeywords = [
            '完结', '全文完', '大结局', '完本', '终章',
            '全书完', '写完', '结束', '【完】', '(完)'
        ];
        
        const hasKeyword = completionKeywords.some(kw => replyContent.includes(kw));
        if (!hasKeyword) return;

        // 获取API配置
        const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
        const modelRecord = await AppDB.appSettings.get('ai-model-name');
        const baseUrlRecord = await AppDB.appSettings.get('ai-api-url');
        
        const apiKey = apiKeyRecord?.value;
        const modelName = modelRecord?.value || 'gpt-4';
        const baseUrl = baseUrlRecord?.value || 'https://api.openai.com/v1';

        if (!apiKey) {
            console.log('[EndlessSummerManager] 未配置API Key，跳过完结检测');
            return;
        }

        try {
            const prompt = `请判断作者是否宣布小说完结。

【更新内容】
${replyContent}

【判断标准】
- 包含"完结"、"全文完"、"大结局"等明确表示完结的词汇
- 作者明确说明小说已经写完

请只回答"是"或"否"：`;

            const apiUrl = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
            const response = await window.callApiViaBridge(apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: modelName,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: 0,
                    max_tokens: 5
                })
            });

            if (!response.ok) {
                throw new Error(`API请求失败: ${response.status}`);
            }

            const data = await response.json();
            const result = data.choices[0].message.content.trim();
            
            if (result === '是') {
                post.status = 'finished';
                await this.savePosts();
                this.renderPostsList();
                console.log(`[EndlessSummerManager] 检测到完结: ${post.title}`);
                this.showToast('🎉 恭喜完结！');
            }
        } catch (error) {
            console.error('[EndlessSummerManager] 完结检测失败:', error);
        }
    },

    /**
     * AI生成帖子
     */
    async generateAIPosts() {
        // 防止重复调用
        if (this.isGeneratingPosts) {
            console.log('[generateAIPosts] 已在生成中，跳过本次调用');
            return;
        }
        this.isGeneratingPosts = true;
        
        // 检查冷却时间
        const now = Date.now();
        if (now - this.lastRefreshTime < this.REFRESH_COOLDOWN) {
            const remaining = Math.ceil((this.REFRESH_COOLDOWN - (now - this.lastRefreshTime)) / 1000);
            this.showToast(`请${remaining}秒后再试`);
            this.isGeneratingPosts = false;
            return;
        }

        // 检查是否在子区页面
        if (!this.currentSubsection) {
            this.showToast('请先进入子区');
            return;
        }

        // 获取API配置（使用SettingsManager统一方法，已改为async）
        let aiConfig;
        if (window.SettingsManager && window.SettingsManager.getAiConfig) {
            aiConfig = await window.SettingsManager.getAiConfig();
        } else {
            const apiUrlRecord = await AppDB.appSettings.get('ai-api-url');
            const apiKeyRecord = await AppDB.appSettings.get('ai-api-key');
            const modelRecord = await AppDB.appSettings.get('ai-model-name');
            aiConfig = {
                apiUrl: apiUrlRecord?.value || '',
                apiKey: apiKeyRecord?.value || '',
                modelName: modelRecord?.value || 'gpt-3.5-turbo'
            };
        }

        if (!aiConfig.apiUrl || !aiConfig.apiKey) {
            this.showToast('请先在设置中配置API信息');
            return;
        }

        // 获取子区配置
        const subsectionConfig = this.getSubsection(this.currentSubsection);
        if (!subsectionConfig) {
            this.showToast('子区配置错误');
            return;
        }

        // 显示加载状态
        const refreshBtn = document.getElementById('es-refresh-btn');
        if (refreshBtn) {
            refreshBtn.style.animation = 'spin 1s linear infinite';
        }

        this.lastRefreshTime = now;

        try {
            // 读取全局自定义提示词
            const globalPromptRecord = await AppDB.appSettings.get('es_global_custom_prompt');
            const globalCustomPrompt = globalPromptRecord?.value?.trim() || '';
            
            // 构建提示词
            const parentSection = subsectionConfig.parentSection;
            const sectionPrompt = this.SECTION_PROMPTS[parentSection] || '';
            const subsectionPrompt = subsectionConfig.prompt || '';
            
            // 获取当前子区最近的帖子标题（用于避免重复）
            const recentPosts = this.posts
                .filter(p => p.subsection === subsectionConfig.id)
                .slice(0, 15)
                .map(p => p.title);
            
            const avoidTitlesSection = recentPosts.length > 0 
                ? `\n【当前板块已有帖子（请确保标题和内容完全不同）】\n${recentPosts.map((t, i) => `${i+1}. ${t}`).join('\n')}\n` 
                : '';
            
            // 生成唯一种子（促进内容差异化）
            const uniqueSeed = Date.now().toString(36) + Math.random().toString(36).substring(2);

            let prompt = `你正在参与一个虚拟论坛的角色扮演活动，扮演"${subsectionConfig.name}"板块的活跃用户。

板块氛围：
${subsectionPrompt}${avoidTitlesSection}

现在请你扮演1-2个不同的用户，模拟他们在论坛发帖和互动的场景。

请以JSON格式回复：
{
  "posts": [
    {
      "title": "[完全原创的作品标题]",
      "summary": "[一句话简介]",
      "author": "[原创笔名]",
      "tags": ["[主题标签]"],
      "chapters": [
        {"type": "author", "content": "[详细的作品简介内容]"},
        {"type": "reader", "reader": "[读者名]", "content": "[评论内容]"},
        {"type": "author", "content": "[章节正文内容]"}
      ]
    }
  ]
}

【创作要求】
- 标题、作者名、内容必须100%原创，不要参考方括号内的占位文字
- 如果有已有帖子列表，确保你的内容与它们完全不同
- 每次生成都要有新的创意和视角
- 生成ID: ${uniqueSeed}

角色扮演要求：
${subsectionConfig.parentSection === 'creation' ? `你正在扮演原创小说作者，在创作区发布连载作品：
  * title: 只写作品名，不要包含【分类】等前缀
  * summary: 一句话介绍本篇小说，可以是精炼短句、悬念、关键信息等，风格不限
  * tags: 根据小说内容自由创建1个主题标签（现代/古代/穿越/玄幻/科幻/悬疑/校园/都市/宫廷/末世/重生/星际等，可自创新标签，不限于示例）
  * chapters[0] (首楼): 详细的作品简介（300-500字），介绍故事背景、人物、主要矛盾
  * chapters[1+] (后续章节): 章节正文，格式多样化（可以用章节名如"第一章"，也可以直接写内容，也可以引号开头，每个作者有自己的风格）` : 
`你正在扮演普通论坛用户，在交流区分享日常生活、心情、话题讨论：
  * title: 话题标题（如"今天遇到的奇葩事"、"最近追的剧真的好看"、"有人和我一样吗"）
  * summary: 一句话概括或留空
  * tags: 可选，留空数组[]或添加话题标签如"吐槽"、"日常"、"求助"、"安利"等
  * chapters[0] (首楼): 发帖内容（200-500字），分享日常、表达观点、提出问题等，自然真实
  * chapters[1+] (互动): 其他用户的评论回复
  
  【重要】这是日常交流区，不要发布小说连载或虚构故事，内容应该是真实的日常分享和话题讨论。`}
- 用户名风格多样（中文/数字/英文混合）
- 内容自然真实，像真人发的

【重要】直接输出JSON，不要包含任何思考过程、markdown标记或其他说明文字。`;

            // 如果有全局提示词，前置注入
            if (globalCustomPrompt) {
                prompt = `${globalCustomPrompt}\n\n${'='.repeat(50)}\n\n${prompt}`;
                console.log('[EndlessSummerManager] 已注入全局提示词');
            }

            // 使用全局 callAIAPI 函数（与微信统一调用方式）
            if (typeof window.callAIAPI !== 'function') {
                throw new Error('callAIAPI 函数未定义');
            }

            // 智能温度选择：创作区1.0，交流区0.8，用户设置更高时优先使用
            const tempRecord = await AppDB.appSettings.get('ai-temperature');
            const userTemperature = parseInt(tempRecord?.value || '7') / 10;
            const minTemperature = subsectionConfig.parentSection === 'creation' ? 1.0 : 0.8;
            const finalTemperature = Math.max(userTemperature, minTemperature);
            console.log(`[EndlessSummerManager] 温度选择: 用户设置=${userTemperature}, 区域最低=${minTemperature}, 最终=${finalTemperature}`);

            const responseText = await window.callAIAPI(prompt, [], null, null, finalTemperature);
            
            // 调试日志：输出AI返回的原始内容
            console.log('[EndlessSummerManager] AI返回原始内容:', responseText);
            
            // 解析JSON
            let result;
            try {
                let cleanContent = responseText.trim();
                
                // 方法1: 尝试提取 markdown 代码块内容
                const codeBlockMatch = cleanContent.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/);
                if (codeBlockMatch) {
                    cleanContent = codeBlockMatch[1].trim();
                    console.log('[EndlessSummerManager] 从代码块中提取JSON');
                } else {
                    // 方法2: 查找完整的 JSON 对象（从第一个 { 到最后一个 }）
                    const firstBrace = cleanContent.indexOf('{');
                    const lastBrace = cleanContent.lastIndexOf('}');
                    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                        cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
                        console.log('[EndlessSummerManager] 通过大括号边界提取JSON');
                    }
                }
                
                console.log('[EndlessSummerManager] 清理后内容前500字符:', cleanContent.substring(0, 500));
                
                // 解析 JSON
                result = JSON.parse(cleanContent);
            } catch (e) {
                console.error('[EndlessSummerManager] JSON解析失败:', e.message);
                console.error('[EndlessSummerManager] 原始内容:', responseText);
                throw new Error('AI返回格式错误');
            }

            if (!result.posts || !Array.isArray(result.posts)) {
                throw new Error('无效的posts数组');
            }

            // 处理生成的帖子（串行化避免并发过载）
            let successCount = 0;
            for (const postData of result.posts) {
                if (await this.createPostFromAI(postData, subsectionConfig)) {
                    successCount++;
                }
            }

            // 停止加载动画
            if (refreshBtn) {
                refreshBtn.style.animation = '';
            }

            if (successCount > 0) {
                this.showToast(`生成成功！创建了${successCount}篇帖子`);
                // 刷新显示
                this.loadSubsectionPosts(this.currentSubsection);
                // 更新主题筛选器
                this.updateSubsectionThemes(this.currentSubsection);
            } else {
                this.showToast('生成失败，请重试');
            }

        } catch (error) {
            console.error('[EndlessSummerManager] AI生成失败:', error);
            this.showToast('生成失败：' + error.message);
            
            // 停止加载动画
            if (refreshBtn) {
                refreshBtn.style.animation = '';
            }
        } finally {
            this.isGeneratingPosts = false;
        }
    },

    /**
     * 从AI数据创建帖子
     */
    async createPostFromAI(postData, subsectionConfig) {
        try {
            if (!postData.title || !postData.author || !postData.chapters || postData.chapters.length === 0) {
                console.error('[EndlessSummerManager] 帖子数据不完整');
                return false;
            }

            // 首楼必须是作者发布
            if (postData.chapters[0].type !== 'author') {
                console.error('[EndlessSummerManager] 首楼必须是作者发布');
                return false;
            }

            const authorUsername = postData.author;
            
            // 检查用户是否已存在，不存在则生成档案
            let user = this.findUserByName(authorUsername);
            if (!user) {
                console.log(`[ES] 新用户${authorUsername}首次出现，生成档案...`);
                user = await this.generateVirtualUser(
                    authorUsername,
                    postData.chapters[0].content,
                    subsectionConfig
                );
                await this.saveUser(user);
                console.log(`[ES] 用户${authorUsername}档案已生成`);
            }
            
            const baseTimestamp = Date.now();

            // 创建帖子对象
            const post = {
                id: baseTimestamp + Math.floor(Math.random() * 1000),
                authorId: user.id,
                authorName: user.name,
                authorAvatar: '',
                section: subsectionConfig.parentSection,
                subsection: subsectionConfig.id,
                title: postData.title,
                summary: postData.summary || '',
                content: postData.chapters[0].content,
                status: 'ongoing',
                timestamp: baseTimestamp,
                views: 0,
                replyCount: 0,
                isPinned: false,
                tags: Array.isArray(postData.tags) ? postData.tags : [],
                replies: []
            };

            // 处理后续章节（作为回复）
            for (let i = 1; i < postData.chapters.length; i++) {
                const chapter = postData.chapters[i];
                const isAuthor = chapter.type === 'author';
                
                // 处理回复者
                let replyUser;
                if (isAuthor) {
                    replyUser = user;
                } else {
                    const readerName = chapter.reader || '匿名';
                    replyUser = this.findUserByName(readerName);
                    if (!replyUser && readerName !== '匿名') {
                        // 新读者，创建档案（简化版，不调用API）
                        replyUser = this.createSimpleUser(readerName);
                        await this.saveUser(replyUser);
                    }
                }
                
                const reply = {
                    id: baseTimestamp + i * 1000,
                    authorId: replyUser ? replyUser.id : '匿名',
                    authorName: replyUser ? replyUser.name : '匿名',
                    authorAvatar: '',
                    content: chapter.content,
                    summary: null, // 后续异步生成
                    timestamp: baseTimestamp + i * 60000 // 每条回复间隔1分钟
                };
                post.replies.push(reply);
                
                // 如果是创作区的作者章节，异步生成总结
                if (isAuthor && subsectionConfig.parentSection === 'creation') {
                    this.generateChapterSummary(chapter.content).then(async summary => {
                        if (summary) {
                            reply.summary = summary;
                            await this.savePosts();
                        }
                    }).catch(err => {
                        console.error('[EndlessSummerManager] 章节总结生成失败:', err);
                    });
                }
            }

            post.replyCount = post.replies.length;

            // 检测是否完结
            const lastChapters = postData.chapters.slice(-3);
            const completionKeywords = ['完结', '全文完', '大结局', '完本', '终章'];
            const hasCompletion = lastChapters.some(ch => 
                completionKeywords.some(kw => ch.content.includes(kw))
            );
            if (hasCompletion) {
                post.status = 'finished';
            }

            // 保存帖子
            this.posts.unshift(post);
            await this.savePosts();

            // 如果是创作区且未完结，触发AI题材识别
            const isCreationSection = ['jichun', 'weidong', 'lieyu'].includes(subsectionConfig.id);
            if (isCreationSection && post.tags.length === 0) {
                // 异步执行，不阻塞
                setTimeout(() => this.autoClassifyGenre(post.id), 1000);
            }

            return true;
        } catch (error) {
            console.error('[EndlessSummerManager] 创建帖子失败:', error);
            return false;
        }
    },

    /**
     * 续写帖子内容（详情页刷新）
     */
    async continuePost(postId) {
        const now = Date.now();
        
        // 检查冷却时间
        if (now - this.lastRefreshTime < this.REFRESH_COOLDOWN) {
            const remaining = Math.ceil((this.REFRESH_COOLDOWN - (now - this.lastRefreshTime)) / 1000);
            this.showToast(`请等待 ${remaining} 秒后再试`);
            return;
        }
        
        const post = this.posts.find(p => p.id === postId);
        if (!post) {
            this.showToast('帖子不存在');
            return;
        }
        
        // 显示加载状态
        const refreshBtn = document.getElementById('es-detail-refresh-btn');
        if (refreshBtn) {
            refreshBtn.style.animation = 'spin 1s linear infinite';
        }
        
        this.lastRefreshTime = now;
        
        try {
            // 根据区域类型调用不同的续写逻辑
            let newContents = [];
            if (post.section === 'creation') {
                newContents = await this.continueCreationPost(post);
            } else {
                newContents = await this.continueDiscussionPost(post);
            }
            
            if (newContents && newContents.length > 0) {
                // 添加新内容到帖子
                const baseTimestamp = Date.now();
                for (let i = 0; i < newContents.length; i++) {
                    const content = newContents[i];
                    const reply = {
                        id: baseTimestamp + i * 1000,
                        authorId: content.authorId || content.author || '匿名',
                        authorName: content.authorName || content.author || '匿名',
                        authorAvatar: '',
                        content: content.content,
                        summary: content.summary || null,
                        timestamp: baseTimestamp + i * 60000
                    };
                    post.replies.push(reply);
                }
                
                post.replyCount = post.replies.length;
                await this.savePosts();
                
                // 刷新详情页
                this.renderPostDetail(post);
                this.showToast(`已添加 ${newContents.length} 条新内容`);
            } else {
                this.showToast('AI未生成新内容');
            }
        } catch (error) {
            console.error('[EndlessSummerManager] 续写失败:', error);
            this.showToast('续写失败: ' + error.message);
        } finally {
            // 重新获取按钮元素（因为 renderPostDetail 会替换按钮）
            const currentBtn = document.getElementById('es-detail-refresh-btn');
            if (currentBtn) {
                currentBtn.style.animation = '';
            }
        }
    },

    /**
     * 创作区续写逻辑
     */
    async continueCreationPost(post) {
        // 读取全局自定义提示词
        const globalPromptRecord = await AppDB.appSettings.get('es_global_custom_prompt');
        const globalCustomPrompt = globalPromptRecord?.value?.trim() || '';
        
        const context = this.buildContinueContext(post);
        const subsection = this.getSubsection(post.subsection);
        
        let prompt = `你正在为小说《${post.title}》续写新的章节。

${context}

【续写要求】
1. 延续现有剧情和人物设定
2. 可以生成1-8个新内容（作者章节或读者评论）
3. 作者章节格式与之前保持一致
4. 注意情节连贯性
5. 读者评论要自然真实（催更、夸奖、吐槽等）

请以JSON格式输出（不要包含markdown标记）：
{
  "updates": [
    {"type": "author", "content": "新章节内容..."},
    {"type": "reader", "reader": "读者昵称", "content": "催更或评论..."}
  ]
}`;

        // 如果有全局提示词，前置注入
        if (globalCustomPrompt) {
            prompt = `${globalCustomPrompt}\n\n${'='.repeat(50)}\n\n${prompt}`;
            console.log('[EndlessSummerManager] 已注入全局提示词（续写）');
        }

        const tempRecord = await AppDB.appSettings.get('ai-temperature');
        const userTemperature = parseInt(tempRecord?.value || '7') / 10;
        const finalTemperature = Math.max(userTemperature, 1.0);
        
        const responseText = await window.callAIAPI(prompt, [], null, null, finalTemperature);
        
        // 解析JSON
        let result;
        try {
            let cleanContent = responseText.trim();
            const codeBlockMatch = cleanContent.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/);
            if (codeBlockMatch) {
                cleanContent = codeBlockMatch[1].trim();
            } else {
                const firstBrace = cleanContent.indexOf('{');
                const lastBrace = cleanContent.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1) {
                    cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
                }
            }
            result = JSON.parse(cleanContent);
        } catch (e) {
            console.error('[EndlessSummerManager] JSON解析失败:', e);
            throw new Error('AI返回格式错误');
        }
        
        if (!result.updates || !Array.isArray(result.updates)) {
            throw new Error('AI返回数据格式错误');
        }
        
        // 处理更新内容，为作者章节生成总结
        const processedUpdates = [];
        for (const update of result.updates) {
            const processed = {
                authorId: update.type === 'author' ? post.authorId : (update.reader || '匿名'),
                authorName: update.type === 'author' ? post.authorName : (update.reader || '匿名'),
                content: update.content
            };
            
            // 如果是作者章节，生成总结
            if (update.type === 'author') {
                try {
                    processed.summary = await this.generateChapterSummary(update.content);
                } catch (e) {
                    console.error('[EndlessSummerManager] 总结生成失败:', e);
                    processed.summary = null;
                }
            }
            
            processedUpdates.push(processed);
        }
        
        return processedUpdates;
    },

    /**
     * 交流区续写逻辑
     */
    async continueDiscussionPost(post) {
        // 读取全局自定义提示词
        const globalPromptRecord = await AppDB.appSettings.get('es_global_custom_prompt');
        const globalCustomPrompt = globalPromptRecord?.value?.trim() || '';
        
        const recentReplies = post.replies.slice(-3).map(r => 
            `${r.authorName}: ${r.content}`
        ).join('\n\n');
        
        let prompt = `论坛帖子《${post.title}》的讨论正在继续。

【主楼】
${post.content}

${recentReplies ? `【最近回复】\n${recentReplies}\n\n` : ''}
请生成1-10条新的讨论回复，模拟不同用户的观点和互动（JSON格式，不要markdown标记）：
{
  "replies": [
    {"author": "用户昵称", "content": "回复内容"}
  ]
}`;

        // 如果有全局提示词，前置注入
        if (globalCustomPrompt) {
            prompt = `${globalCustomPrompt}\n\n${'='.repeat(50)}\n\n${prompt}`;
            console.log('[EndlessSummerManager] 已注入全局提示词（讨论）');
        }

        const tempRecord = await AppDB.appSettings.get('ai-temperature');
        const userTemperature = parseInt(tempRecord?.value || '7') / 10;
        const finalTemperature = Math.max(userTemperature, 0.8);
        
        const responseText = await window.callAIAPI(prompt, [], null, null, finalTemperature);
        
        // 解析JSON
        let result;
        try {
            let cleanContent = responseText.trim();
            const codeBlockMatch = cleanContent.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/);
            if (codeBlockMatch) {
                cleanContent = codeBlockMatch[1].trim();
            } else {
                const firstBrace = cleanContent.indexOf('{');
                const lastBrace = cleanContent.lastIndexOf('}');
                if (firstBrace !== -1 && lastBrace !== -1) {
                    cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
                }
            }
            result = JSON.parse(cleanContent);
        } catch (e) {
            console.error('[EndlessSummerManager] JSON解析失败:', e);
            throw new Error('AI返回格式错误');
        }
        
        if (!result.replies || !Array.isArray(result.replies)) {
            throw new Error('AI返回数据格式错误');
        }
        
        return result.replies.map(r => ({
            authorId: r.author || '匿名',
            authorName: r.author || '匿名',
            content: r.content
        }));
    },

    /**
     * 构建续写上下文
     */
    buildContinueContext(post) {
        const context = [];
        const replyCount = post.replies.length;
        
        // 1. 基础信息
        context.push(`【作品信息】`);
        context.push(`标题：${post.title}`);
        if (post.summary) {
            context.push(`简介：${post.summary}`);
        }
        context.push(`首楼：${post.content.substring(0, 300)}${post.content.length > 300 ? '...' : ''}`);
        context.push('');
        
        // 2. 章节处理策略
        if (replyCount === 0) {
            context.push('【当前状态】首楼已发布，尚无后续章节');
        } else if (replyCount <= 5) {
            // 章节少：发送完整内容
            context.push(`【已有章节（共${replyCount}章）】`);
            post.replies.forEach((reply, i) => {
                context.push(`\n第${i+1}章（${reply.authorName}）：`);
                context.push(reply.content);
            });
        } else {
            // 章节多：前面用总结，最后2章完整
            const summarizedCount = replyCount - 2;
            
            context.push(`【前期章节总结（共${summarizedCount}章）】`);
            post.replies.slice(0, summarizedCount).forEach((reply, i) => {
                if (reply.summary) {
                    context.push(`第${i+1}章：${reply.summary}`);
                } else {
                    context.push(`第${i+1}章：${reply.content.substring(0, 100)}...`);
                }
            });
            
            context.push('');
            context.push(`【近期章节（完整内容）】`);
            
            post.replies.slice(-2).forEach((reply, i) => {
                const chapterNum = summarizedCount + i + 1;
                context.push(`\n第${chapterNum}章（${reply.authorName}）：`);
                context.push(reply.content);
            });
        }
        
        return context.join('\n');
    },

    /**
     * 生成章节总结
     */
    async generateChapterSummary(content) {
        const prompt = `请用一句话总结以下章节的核心内容（20字以内，只输出总结文字，不要引号和其他标记）：\n\n${content}`;
        
        try {
            const summary = await window.callAIAPI(prompt, [], null, null, 0.3);
            return summary.trim().replace(/^[\"']|[\"']$/g, '');
        } catch (error) {
            console.error('[EndlessSummerManager] 总结生成失败:', error);
            return null;
        }
    },

    /**
     * 生成虚拟用户档案（调用API）
     */
    async generateVirtualUser(name, content, context) {
        const prompt = `你正在为虚拟论坛用户"${name}"创建独一无二的个性档案。

【核心原则】
1. 完全自由创造，不要参考任何"常见分类"
2. 想象这是一个真实存在的人，TA有什么别人没有的独特偏好？
3. 可以具体到任何细节（某种天气、某个物件、某句话、某个瞬间）
4. 可以抽象到某种感觉（说不清的氛围感、莫名的共鸣点）
5. 越独特、越"奇怪"、越不常见，越好

【用户首次内容】
${content.substring(0, 800)}

【板块】${context.name}

【任务】
根据内容和板块，创造性地生成这个用户的完整档案。

用自然语言描述，就像在介绍一个真实朋友。
不要生成"喜欢现代文"、"偏好意识流"这样教科书式的内容。
应该生成"对雨后石板路有执念"、"喜欢看主角做决定前的心理挣扎"这样具体真实的描述。

输出JSON（不要markdown标记）：
{
  "personality": [65,80,45,30,85,70,80,55,40,25],
  "likes": [
    "自然语言描述的独特喜好1",
    "自然语言描述的独特喜好2",
    ...至少10条
  ],
  "dislikes": [
    "自然语言描述的厌恶1",
    ...至少3条
  ],
  "quirks": [
    "有趣的癖好/习惯1",
    ...至少3条
  ],
  "bio": "一句话概括这个用户（20字内）"
}

personality数组是10个0-100的数字，分别代表：
[外向性, 宜人性, 尽责性, 神经质, 开放性, 活跃度, 创作欲, 社交性, 情绪化, 批判性]
根据用户内容和你的想象随机生成，不要都是50。`;

        try {
            const response = await window.callAIAPI(prompt, [], null, null, 0.7);
            
            // 解析JSON
            let userData;
            try {
                let cleanContent = response.trim();
                const codeBlockMatch = cleanContent.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/);
                if (codeBlockMatch) {
                    cleanContent = codeBlockMatch[1].trim();
                } else {
                    const firstBrace = cleanContent.indexOf('{');
                    const lastBrace = cleanContent.lastIndexOf('}');
                    if (firstBrace !== -1 && lastBrace !== -1) {
                        cleanContent = cleanContent.substring(firstBrace, lastBrace + 1);
                    }
                }
                userData = JSON.parse(cleanContent);
            } catch (e) {
                console.error('[ES] 用户数据解析失败:', e);
                // 使用默认数据
                userData = this.getDefaultUserData();
            }
            
            // 创建用户对象
            const user = {
                id: `u_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                name: name,
                avatar: this.getRandomAvatar(),
                p: userData.personality || [50,50,50,50,50,50,50,50,50,50],
                likes: userData.likes || [],
                dislikes: userData.dislikes || [],
                quirks: userData.quirks || [],
                bio: userData.bio || '神秘的论坛用户',
                posts: [],
                stats: {p:0, r:0, w:0},
                created: Date.now(),
                lastActive: Date.now()
            };
            
            return user;
        } catch (error) {
            console.error('[ES] 生成用户档案失败:', error);
            return this.createSimpleUser(name);
        }
    },

    /**
     * 创建简化用户（不调用API）
     */
    createSimpleUser(name) {
        return {
            id: `u_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
            name: name,
            avatar: this.getRandomAvatar(),
            p: this.getRandomPersonality(),
            likes: ['暂无数据'],
            dislikes: [],
            quirks: [],
            bio: '神秘的论坛用户',
            posts: [],
            stats: {p:0, r:0, w:0},
            created: Date.now(),
            lastActive: Date.now()
        };
    },

    /**
     * 获取随机头像
     */
    getRandomAvatar() {
        const avatars = ['🌸', '🌙', '⭐', '🌊', '🍃', '☀️', '🌈', '🎭', '🎨', '📚', '✨', '🌅', '🦋', '🌺', '🎪'];
        return avatars[Math.floor(Math.random() * avatars.length)];
    },

    /**
     * 获取随机人格（正态分布）
     */
    getRandomPersonality() {
        const result = [];
        for (let i = 0; i < 10; i++) {
            // 正态分布：50±30
            const val = Math.max(0, Math.min(100, Math.floor(50 + (Math.random() - 0.5) * 60)));
            result.push(val);
        }
        return result;
    },

    /**
     * 获取默认用户数据
     */
    getDefaultUserData() {
        return {
            personality: this.getRandomPersonality(),
            likes: ['细腻的情感描写', '真实的人物塑造', '流畅的叙事节奏'],
            dislikes: ['烂尾', '逻辑混乱'],
            quirks: ['爱收藏好句子'],
            bio: '热爱阅读的论坛用户'
        };
    },

    /**
     * 按名称查找用户（优先查找真实账号，再查找虚拟用户）
     */
    findUserByName(name) {
        // 先在真实账号中查找
        const account = this.accounts.find(acc => acc.displayName === name);
        if (account) {
            return this.getUser(account.id);  // 使用统一的 getUser 方法
        }
        
        // 如果不是真实账号，再从虚拟用户索引中查找
        const userId = this.userNameIndex[name];
        if (userId) {
            return this.virtualUsers.find(u => u.id === userId);
        }
        return null;
    },

    /**
     * 按ID获取用户（优先查找真实账号，再查找虚拟用户）
     */
    getUser(userId) {
        // 先在真实账号中查找
        const account = this.accounts.find(acc => acc.id === userId);
        if (account) {
            // 返回统一格式的用户对象
            return {
                id: account.id,
                name: account.displayName,
                avatar: account.avatar || '👤',
                bio: account.profile?.bio || '',
                signature: account.profile?.signature || '',
                joinDate: account.profile?.joinDate || Date.now(),
                mood: account.profile?.mood || '',
                postCount: account.postCount || 0,
                replyCount: account.replyCount || 0,
                likeCount: account.likeCount || 0,
                followerCount: account.followerCount || 0,
                isRealAccount: true  // 标记为真实账号
            };
        }
        
        // 如果不是真实账号，再从虚拟用户中查找
        return this.virtualUsers.find(u => u.id === userId);
    },

    /**
     * 保存用户
     */
    async saveUser(user) {
        const existingIndex = this.virtualUsers.findIndex(u => u.id === user.id);
        if (existingIndex !== -1) {
            this.virtualUsers[existingIndex] = user;
        } else {
            this.virtualUsers.push(user);
            this.userNameIndex[user.name] = user.id;
        }
        
        // 保存到IndexedDB
        try {
            await AppDB.esUsers.clear();
            if (this.virtualUsers.length > 0) {
                await AppDB.esUsers.bulkPut(this.virtualUsers);
            }
            await AppDB.appSettings.put({ key: 'es_user_index', value: this.userNameIndex });
        } catch (e) {
            console.error('[ES] 保存用户失败:', e);
        }
    },

    /**
     * 加载所有用户
     */
    async loadUsers() {
        try {
            this.virtualUsers = await AppDB.esUsers.toArray() || [];
            const indexRecord = await AppDB.appSettings.get('es_user_index');
            this.userNameIndex = indexRecord?.value || {};
            
            console.log(`[ES] 已加载${this.virtualUsers.length}个虚拟用户`);
        } catch (e) {
            console.error('[ES] 加载用户失败:', e);
            this.virtualUsers = [];
            this.userNameIndex = {};
        }
    },

    /**
     * 获取用户所有帖子
     */
    getUserPosts(userId) {
        return this.posts.filter(p => p.authorId === userId);
    },

    /**
     * 显示用户主页
     */
    showUserPage(userId) {
        const user = this.getUser(userId);
        if (!user) {
            this.showToast('用户不存在');
            return;
        }
        
        this.currentUserId = userId;
        this.renderUserPage(user);
        NavigationManager.navigate('endlesssummer-user');
    },

    /**
     * 渲染用户主页
     */
    renderUserPage(user) {
        const container = document.getElementById('es-user-container');
        if (!container) return;
        
        // 获取用户帖子
        const userPosts = this.getUserPosts(user.id);
        
        // 更新用户统计
        user.stats.p = userPosts.length;
        user.stats.w = userPosts.reduce((sum, p) => sum + (p.content?.length || 0), 0);
        
        // 计算回复数
        let replyCount = 0;
        this.posts.forEach(post => {
            if (post.replies) {
                replyCount += post.replies.filter(r => r.authorId === user.id).length;
            }
        });
        user.stats.r = replyCount;
        
        const registerDate = new Date(user.created).toLocaleDateString('zh-CN');
        
        container.innerHTML = `
            <!-- 用户信息卡片 -->
            <div class="es-user-card">
                <div class="es-user-avatar">${user.avatar}</div>
                <div class="es-user-info">
                    <div class="es-user-name">${this.escapeHtml(user.name)}</div>
                    <div class="es-user-id">ID: ${user.id.substring(0, 12)}...</div>
                    <div class="es-user-bio">${this.escapeHtml(user.bio)}</div>
                </div>
            </div>
            
            <!-- 统计信息 -->
            <div class="es-user-stats">
                <div class="es-stat-item">
                    <div class="es-stat-value">${user.stats.p}</div>
                    <div class="es-stat-label">发帖</div>
                </div>
                <div class="es-stat-item">
                    <div class="es-stat-value">${user.stats.r}</div>
                    <div class="es-stat-label">回复</div>
                </div>
                <div class="es-stat-item">
                    <div class="es-stat-value">${(user.stats.w / 10000).toFixed(1)}万</div>
                    <div class="es-stat-label">字数</div>
                </div>
            </div>
            
            <!-- 注册时间 -->
            <div class="es-user-register">注册于 ${registerDate}</div>
            
            ${user.likes.length > 0 && user.likes[0] !== '暂无数据' ? `
            <!-- 偏好信息 -->
            <div class="es-user-section">
                <div class="es-section-title">💫 TA的偏好</div>
                <div class="es-preference-list">
                    ${user.likes.slice(0, 5).map(like => 
                        `<div class="es-preference-item">• ${this.escapeHtml(like)}</div>`
                    ).join('')}
                    ${user.likes.length > 5 ? `<div class="es-preference-more">还有${user.likes.length - 5}条...</div>` : ''}
                </div>
            </div>` : ''}
            
            ${user.quirks.length > 0 ? `
            <!-- 特点 -->
            <div class="es-user-section">
                <div class="es-section-title">✨ TA的特点</div>
                <div class="es-quirks-list">
                    ${user.quirks.map(quirk => 
                        `<div class="es-quirk-tag">${this.escapeHtml(quirk)}</div>`
                    ).join('')}
                </div>
            </div>` : ''}
            
            <!-- TA的作品 -->
            <div class="es-user-section">
                <div class="es-section-title">📚 TA的作品 (${userPosts.length})</div>
                ${userPosts.length > 0 ? `
                    <div class="es-user-posts">
                        ${userPosts.map(post => this.renderUserPostItem(post)).join('')}
                    </div>
                ` : '<div class="es-empty-state">暂无作品</div>'}
            </div>
        `;
        
        // 绑定帖子点击事件
        container.querySelectorAll('.es-user-post-item').forEach(item => {
            item.addEventListener('click', () => {
                vibrate();
                const postId = parseInt(item.dataset.postId);
                this.showPostDetail(postId);
            });
        });
    },

    /**
     * 渲染用户帖子项
     */
    renderUserPostItem(post) {
        const tag = (post.tags && post.tags.length > 0) ? post.tags[0] : '';
        const status = post.status === 'finished' ? '已完结' : '连载中';
        const chapters = post.replies ? post.replies.length + 1 : 1;
        const words = Math.floor((post.content?.length || 0) / 1000 * 10) / 10;
        
        return `
            <div class="es-user-post-item" data-post-id="${post.id}">
                <div class="es-post-title-row">
                    ${tag ? `<span class="es-post-tag">[${this.escapeHtml(tag)}]</span>` : ''}
                    <span class="es-post-title">${this.escapeHtml(post.title)}</span>
                </div>
                <div class="es-post-meta">
                    <span>${status}</span>
                    <span>•</span>
                    <span>${chapters}章</span>
                    <span>•</span>
                    <span>${words}万字</span>
                </div>
            </div>
        `;
    },

    /**
     * 显示帖子详情
     */
    async showPostDetail(postId, page = 1) {
        const post = this.posts.find(p => p.id === postId);
        if (!post) {
            console.error('[EndlessSummerManager] 帖子不存在');
            return;
        }

        // 增加浏览量
        post.views++;
        await this.savePosts();
        this.currentPostId = postId;
        this.currentPage = page; // 设置当前页码

        // 渲染详情页
        this.renderPostDetail(post);

        NavigationManager.navigate('endlesssummer-detail');
    },

    /**
     * 渲染帖子详情
     */
    renderPostDetail(post) {
        const container = document.getElementById('es-detail-container');
        if (!container) return;

        // 【"再次回复无反应"bug 单点根治】重建 DOM 前必须清 showReplyForm 留下的 clickOutsideHandler
        // 否则下次点回复按钮: 同一 click event bubble 到 document → 旧 handler 立即关掉刚开的 form
        // (同 tick 内开+关 → 视觉上完全无反应,必须大退恢复)。覆盖 submitReply/editPost/deleteReply/
        // continuePost/toggleFavorPost/分页 共 6 个 buggy 调用方。首次进入 form 不存在时全 no-op。
        this.hideReplyForm();

        const tag = (post.tags && post.tags.length > 0) ? post.tags[0] : this.getPostTag(post.section);
        const hasIntro = post.section === 'admin' || post.section === 'creation';
        const intro = post.summary ? post.summary : '-';
        
        // 连载状态
        let serialStatus = '';
        if (post.section === 'admin') {
            serialStatus = '公告';
        } else if (post.section === 'creation') {
            serialStatus = post.serialStatus || '连载中';
        }
        
        // 是否收藏
        const isFavored = this.currentAccount?.favoredPosts?.includes(post.id);
        
        container.innerHTML = `
            ${this.currentPage === 1 ? `<div class="es-detail-post">
                <!-- 第一排：标签+标题 -->
                <div class="es-detail-title">[${tag}]${this.escapeHtml(post.title)}</div>
                
                <!-- 标题分隔线 -->
                <div class="es-title-divider"></div>
                
                <!-- 第二排：作者信息+楼层 -->
                <div class="es-detail-meta-row">
                    <div class="es-detail-author-info">
                        <span class="es-author-text es-author-link" data-author-id="${post.authorId}">${post.authorName}</span>
                        <span class="es-detail-time">发表于 ${this.formatTimeDetailed(post.timestamp)}</span>
                        <span class="es-author-only" data-author-id="${post.authorId}">| 只看该作者</span>
                    </div>
                    <div class="es-floor-label">楼主</div>
                </div>
                
                <!-- 作者信息分隔线 -->
                <div class="es-meta-divider"></div>
                
                ${hasIntro ? `<!-- 第三排：内容简介 -->
                <div class="es-detail-intro">内容简介：${this.escapeHtml(intro)}</div>` : ''}
                
                ${serialStatus ? `<!-- 第四排：连载进度 -->
                <div class="es-detail-status">连载进度：${serialStatus}</div>
                
                <!-- 连载进度分隔线 -->
                <div class="es-status-divider"></div>` : ''}
                
                <!-- 帖子正文 -->
                <div class="es-detail-content">${this.escapeHtml(post.content).replace(/\n/g, '<br>')}</div>
                
                <!-- 居中操作栏 -->
                <div class="es-detail-actions">
                    <button class="es-action-btn ${isFavored ? 'active' : ''}" data-action="favor">
                        ${isFavored ? '已收藏' : '收藏'}
                    </button>
                    <button class="es-action-btn" data-action="like">点赞</button>
                    <button class="es-action-btn" data-action="gift">投喂</button>
                </div>
                
                <!-- 底部操作 -->
                <div class="es-detail-footer">
                    <button class="es-footer-btn" data-action="reply">回复</button>
                    <button class="es-footer-btn" data-action="report">举报</button>
                </div>
            </div>` : ''}
            
            <!-- 回复列表 -->
            <div class="es-replies-section">
                <div class="es-replies-list" id="es-replies-list">
                    ${this.renderReplies(post)}
                </div>
            </div>
            
            <!-- 独立回复按钮 -->
            <div class="es-direct-reply-container">
                <button id="es-direct-reply-btn" class="es-direct-reply-btn">💬 回复</button>
            </div>
            
            ${this.renderPagination(post)}
            
            <!-- 回复输入框（默认隐藏） -->
            <div class="es-reply-form" id="es-reply-form" style="display:none;">
                <div id="es-quote-tag" class="es-quote-tag" style="display:none;">
                    <span id="es-quote-text"></span>
                    <button id="es-cancel-quote" class="es-cancel-quote-btn">×</button>
                </div>
                <textarea id="es-reply-input" class="es-reply-textarea" placeholder="写下你的回复..."></textarea>
                <div class="es-reply-form-actions">
                    <button id="es-submit-reply-btn" class="es-primary-btn">发送</button>
                </div>
            </div>
        `;

        this.bindPostDetailEvents(post);
    },

    /**
     * 渲染回复列表
     */
    renderReplies(post) {
        if (!post.replies || post.replies.length === 0) return '';
        
        // 计算当前页的楼层范围
        const pageStart = (this.currentPage - 1) * this.POSTS_PER_PAGE + 1;
        const pageEnd = this.currentPage * this.POSTS_PER_PAGE;
        
        // 过滤当前页的回复
        const filteredReplies = post.replies.filter((reply, index) => {
            const floorNum = index + 2; // 楼层号从2开始
            return floorNum >= pageStart && floorNum <= pageEnd;
        });
        
        return filteredReplies.map((reply) => {
            const actualIndex = post.replies.indexOf(reply);
            const floorNum = actualIndex + 2;
            
            let floorLabel = '';
            if (floorNum === 2) floorLabel = '沙发';
            else if (floorNum === 3) floorLabel = '板凳';
            else if (floorNum === 4) floorLabel = '地板';
            else floorLabel = `${floorNum}楼`;
            
            return `
                <div class="es-reply-item" data-author-id="${reply.authorId}">
                    <!-- 第一排：作者信息+楼层 -->
                    <div class="es-reply-meta-row">
                        <div class="es-reply-author-info">
                            <span class="es-author-text es-author-link" data-author-id="${reply.authorId}">${reply.authorName}</span>
                            <span class="es-reply-time">发表于 ${this.formatTimeDetailed(reply.timestamp)}</span>
                            <span class="es-author-only" data-author-id="${reply.authorId}">| 只看该作者</span>
                        </div>
                        <div class="es-floor-label">${floorLabel}</div>
                    </div>
                    
                    ${reply.quotedFloor ? `
                    <!-- 引用卡片 -->
                    <div class="es-quote-card">
                        <div class="es-quote-header">引用 ${reply.quotedFloor}楼 @${reply.quotedAuthor || '未知'}</div>
                        <div class="es-quote-content">${this.escapeHtml(reply.quotedContent || '').substring(0, 100)}${reply.quotedContent && reply.quotedContent.length > 100 ? '...' : ''}</div>
                    </div>
                    ` : ''}
                    
                    <!-- 回复内容 -->
                    <div class="es-reply-content">${this.escapeHtml(reply.content).replace(/\n/g, '<br>')}</div>
                    
                    ${reply.summary && post.section === 'creation' && reply.authorId === post.authorId ? `
                    <!-- 章节总结 -->
                    <div class="es-chapter-summary" data-reply-id="${actualIndex}">
                        <div class="es-summary-icon">📝</div>
                        <div class="es-summary-label">本章总结</div>
                        <div class="es-summary-text">${this.escapeHtml(reply.summary)}</div>
                    </div>` : ''}
                    
                    <!-- 底部操作 -->
                    <div class="es-reply-footer">
                        <button class="es-footer-btn" data-action="reply-to" data-floor="${floorNum}" data-author="${reply.authorName}" data-content="${this.escapeHtml(reply.content).substring(0, 100)}">回复</button>
                        <div class="es-reply-actions-right">
                            <button class="es-footer-btn" data-action="like-reply" data-reply-id="${actualIndex}">点赞</button>
                            <button class="es-footer-btn" data-action="report-reply" data-reply-id="${actualIndex}">举报</button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    },

    /**
     * 渲染页码导航
     */
    renderPagination(post) {
        const totalFloors = (post.replies?.length || 0) + 1;
        const totalPages = Math.ceil(totalFloors / this.POSTS_PER_PAGE);
        
        if (totalPages <= 1) return '';
        
        const pages = [];
        const currentPage = this.currentPage;
        
        for (let i = 1; i <= totalPages; i++) {
            if (
                i === 1 ||
                i === totalPages ||
                (i >= currentPage - 2 && i <= currentPage + 2)
            ) {
                pages.push(i);
            } else if (pages[pages.length - 1] !== '...') {
                pages.push('...');
            }
        }
        
        return `
            <div class="es-pagination">
                ${currentPage > 1 ? `<button class="es-page-btn" data-action="prev-page">« 上一页</button>` : ''}
                ${pages.map(p => {
                    if (p === '...') {
                        return '<span class="es-page-ellipsis">...</span>';
                    } else {
                        return `<button class="es-page-btn ${p === currentPage ? 'active' : ''}" data-page="${p}">${p}</button>`;
                    }
                }).join('')}
                ${currentPage < totalPages ? `<button class="es-page-btn" data-action="next-page">下一页 »</button>` : ''}
            </div>
        `;
    },

    /**
     * 绑定帖子详情页事件
     */
    bindPostDetailEvents(post) {
        // 为帖子主体添加双击操作（仅管理员）
        const detailPost = document.querySelector('.es-detail-post');
        if (detailPost) {
            this.addDoubleClickEvent(detailPost, () => {
                this.showPostActionModal('post', post.id);
            });
        }
        
        // 为每条回复添加双击删除（仅管理员）
        const replyItems = document.querySelectorAll('.es-reply-item');
        replyItems.forEach((replyItem, index) => {
            this.addDoubleClickEvent(replyItem, () => {
                this.showDeleteConfirm('reply', index, { postId: post.id });
            });
        });
        
        // 收藏按钮
        const favorBtn = document.querySelector('[data-action="favor"]');
        if (favorBtn) {
            favorBtn.addEventListener('click', () => {
                vibrate();
                this.toggleFavorPost(post.id);
            });
        }
        
        // 点赞按钮
        const likeBtn = document.querySelector('[data-action="like"]');
        if (likeBtn) {
            likeBtn.addEventListener('click', () => {
                vibrate();
                this.likePost(post.id);
            });
        }
        
        // 投喂按钮
        const giftBtn = document.querySelector('[data-action="gift"]');
        if (giftBtn) {
            giftBtn.addEventListener('click', () => {
                vibrate();
                this.showGiftDialog(post);
            });
        }
        
        // 回复按钮
        document.querySelectorAll('[data-action="reply"]').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                this.showReplyForm();
                btn.classList.add('active');
            });
        });
        
        // 引用回复按钮
        document.querySelectorAll('[data-action="reply-to"]').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                const floor = btn.dataset.floor;
                const author = btn.dataset.author;
                const content = btn.dataset.content;
                this.showReplyForm(floor, author, content);
                btn.classList.add('active');
            });
        });
        
        // 独立回复按钮
        const directReplyBtn = document.getElementById('es-direct-reply-btn');
        if (directReplyBtn) {
            directReplyBtn.addEventListener('click', () => {
                vibrate();
                this.showReplyForm();
            });
        }
        
        // 取消引用按钮
        const cancelQuoteBtn = document.getElementById('es-cancel-quote');
        if (cancelQuoteBtn) {
            cancelQuoteBtn.addEventListener('click', () => {
                vibrate();
                this.cancelQuote();
            });
        }
        
        // 举报按钮
        document.querySelectorAll('[data-action="report"], [data-action="report-reply"]').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                const replyId = btn.dataset.replyId;
                this.showReportDialog(post.id, replyId);
                btn.classList.add('active');
            });
        });
        
        // 点赞回复按钮
        document.querySelectorAll('[data-action="like-reply"]').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                this.likeReply(post.id, btn.dataset.replyId);
            });
        });
        
        // 只看该作者
        document.querySelectorAll('.es-author-only').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                const authorId = btn.dataset.authorId;
                this.filterByAuthor(post, authorId);
            });
        });
        
        // 取消回复
        const cancelBtn = document.getElementById('es-cancel-reply-btn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                vibrate();
                this.hideReplyForm();
            });
        }
        
        // 提交回复
        const submitBtn = document.getElementById('es-submit-reply-btn');
        if (submitBtn) {
            submitBtn.addEventListener('click', () => {
                vibrate();
                this.submitReply();
            });
        }
        
        // 页码导航事件
        document.querySelectorAll('.es-page-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                const action = btn.dataset.action;
                const page = btn.dataset.page;
                
                if (action === 'prev-page') {
                    this.showPostDetail(post.id, this.currentPage - 1);
                } else if (action === 'next-page') {
                    this.showPostDetail(post.id, this.currentPage + 1);
                } else if (page) {
                    this.showPostDetail(post.id, parseInt(page));
                }
            });
        });
        
        // 详情页刷新按钮（移除旧事件，避免累积）
        const detailRefreshBtn = document.getElementById('es-detail-refresh-btn');
        if (detailRefreshBtn) {
            const newBtn = detailRefreshBtn.cloneNode(true);
            detailRefreshBtn.parentNode.replaceChild(newBtn, detailRefreshBtn);
            newBtn.addEventListener('click', () => {
                vibrate();
                this.continuePost(post.id);
            });
        }
        
        // 总结展开/折叠事件
        document.querySelectorAll('.es-chapter-summary').forEach(summaryDiv => {
            summaryDiv.addEventListener('click', () => {
                vibrate();
                summaryDiv.classList.toggle('expanded');
            });
        });
        
        // 作者名点击事件
        document.querySelectorAll('.es-author-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.stopPropagation();
                vibrate();
                const authorId = link.dataset.authorId;
                if (authorId && authorId !== '匿名') {
                    this.showUserPage(authorId);
                }
            });
        });
    },

    /**
     * 提交回复
     */
    async submitReply() {
        if (!this.isLoggedIn) {
            this.showToast('请先登录');
            return;
        }
        
        // 防止重复回复
        if (this.isReplying) {
            console.log('submitReply: 正在回复中');
            return;
        }
        this.isReplying = true;
        
        try {
            const input = document.getElementById('es-reply-input');
            const content = input?.value.trim();

            if (!content) {
                this.showToast('请输入回复内容');
                return;
            }

        const post = this.posts.find(p => p.id === this.currentPostId);
        if (!post) return;

        const reply = {
            id: Date.now(),
            authorId: this.currentAccount.id,
            authorName: this.currentAccount.displayName,
            authorAvatar: this.currentAccount.avatar,
            content: content,
            timestamp: Date.now(),
            quotedFloor: this.currentQuote?.floor || null,
            quotedContent: this.currentQuote?.content || null,
            quotedAuthor: this.currentQuote?.author || null
        };

        post.replies.push(reply);
        post.replyCount = post.replies.length;
        
        // 清除引用
        this.currentQuote = null;
        
        await this.savePosts();

        // 更新账号统计
        this.currentAccount.replyCount++;
        // 回复奖励1积分
        this.addPoints(1, '回复帖子');
        
        await this.saveAccounts();
        this.showLoggedInState();

        // 重新渲染
        this.renderPostDetail(post);

        this.showToast('回复成功！+1积分');
        
        // 如果是作者自己的回复且在创作区，检测是否完结
        const isAuthorReply = reply.authorId === post.authorId;
        const isCreationSection = ['jichun', 'weidong', 'lieyu'].includes(post.subsection);
        if (isAuthorReply && isCreationSection && content.length > 10) {
            this.detectCompletion(post.id, content);
        }
        } finally {
            this.isReplying = false;
        }
    },

    /**
     * 工具函数
     */
    getCategoryName(category) {
        const names = {
            'novel': '小说',
            'daily': '日常',
            'creation': '创作',
            'poetry': '诗歌',
            'other': '其他'
        };
        return names[category] || '其他';
    },

    formatTime(timestamp) {
        const now = Date.now();
        const diff = now - timestamp;
        const minute = 60 * 1000;
        const hour = 60 * minute;
        const day = 24 * hour;

        if (diff < minute) {
            return '刚刚';
        } else if (diff < hour) {
            return `${Math.floor(diff / minute)}分钟前`;
        } else if (diff < day) {
            return `${Math.floor(diff / hour)}小时前`;
        } else if (diff < 2 * day) {
            const date = new Date(timestamp);
            return `昨天 ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        } else {
            const date = new Date(timestamp);
            return `${date.getMonth() + 1}-${date.getDate()} ${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        }
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    showToast(message) {
        const toast = document.createElement('div');
        toast.className = 'es-toast';
        toast.textContent = message;
        toast.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(44, 44, 46, 0.95);
            color: #ffffff;
            padding: 12px 24px;
            border-radius: 20px;
            font-size: 14px;
            z-index: 10000;
            border: 1px solid rgba(102, 126, 234, 0.3);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
            animation: es-toast-fade 2s ease-in-out;
        `;

        document.body.appendChild(toast);

        setTimeout(() => {
            toast.remove();
        }, 2000);
    },

    /**
     * 生成页码显示
     * @param {number} replyCount - 回复数量
     * @returns {string} - 页码显示HTML
     */
    generatePageDisplay(replyCount) {
        if (replyCount === 0) {
            return ''; // 没有回复不显示
        }
        
        const totalFloors = replyCount + 1; // 包含首楼
        const totalPages = Math.ceil(totalFloors / this.POSTS_PER_PAGE);
        
        if (totalPages === 1) {
            return ''; // 只有一页不显示
        }
        
        // 生成可点击的页码HTML
        if (totalPages <= 6) {
            const pageLinks = [];
            for (let i = 2; i <= totalPages; i++) {
                pageLinks.push(`<span class="es-page-num" data-page="${i}">${i}</span>`);
            }
            return '...' + pageLinks.join(' ');
        } else {
            const links = [];
            for (let i = 2; i <= 6; i++) {
                links.push(`<span class="es-page-num" data-page="${i}">${i}</span>`);
            }
            return '...' + links.join(' ') + ` ... <span class="es-page-num" data-page="${totalPages}">${totalPages}</span>`;
        }
    },

    /**
     * 获取帖子标签
     * @param {string} section - 板块名称
     * @returns {string} - 标签文本
     */
    getPostTag(section) {
        const tagMap = {
            'admin': '公告',
            'creation': '创作',
            'discussion': '交流'
        };
        return tagMap[section] || '其他';
    },

    /**
     * 更新创作区和交流区子版块统计
     */
    updateSubsectionStats() {
        // 【修复】从 this.subsections 动态遍历所有子区
        const allSubsections = this.subsections || [];
        
        // 未登录时，所有统计显示为0
        if (!this.isLoggedIn) {
            allSubsections.forEach(sub => {
                const todayEl = document.getElementById(`es-${sub.id}-today`);
                const postsEl = document.getElementById(`es-${sub.id}-posts`);
                const totalEl = document.getElementById(`es-${sub.id}-total`);
                
                if (todayEl) todayEl.textContent = '0';
                if (postsEl) postsEl.textContent = '0';
                if (totalEl) totalEl.textContent = '0';
            });
            return;
        }
        
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        
        // 遍历所有子区更新统计
        allSubsections.forEach(sub => {
            // 筛选该子版块的帖子（通过帖子的subsection字段）
            const subsectionPosts = this.posts.filter(post => 
                post.subsection === sub.id
            );
            
            // 计算今日发布数
            const todayCount = subsectionPosts.filter(post => {
                const postDate = new Date(post.timestamp);
                postDate.setHours(0, 0, 0, 0);
                return postDate.getTime() === today.getTime();
            }).length;
            
            // 更新DOM
            const todayEl = document.getElementById(`es-${sub.id}-today`);
            const postsEl = document.getElementById(`es-${sub.id}-posts`);
            const totalEl = document.getElementById(`es-${sub.id}-total`);
            
            if (todayEl) todayEl.textContent = todayCount;
            if (postsEl) postsEl.textContent = subsectionPosts.length;
            if (totalEl) totalEl.textContent = subsectionPosts.length;
        });
    },

    /**
     * 显示子版块页面
     * @param {string} subsection - 子版块名称
     */
    showSubsectionPage(subsection) {
        const subsectionConfig = this.getSubsection(subsection);
        
        if (!subsectionConfig) {
            this.showToast('板块不存在');
            return;
        }
        
        // 保存当前子区ID
        this.currentSubsection = subsection;
        
        // 更新标题
        const titleEl = document.getElementById('es-subsection-view-title');
        if (titleEl) titleEl.textContent = subsectionConfig.name;
        
        // 显示提示词
        const promptEl = document.getElementById('es-subsection-prompt');
        if (promptEl) {
            if (subsectionConfig.prompt) {
                promptEl.textContent = subsectionConfig.prompt;
            } else {
                promptEl.textContent = '该板块暂无说明';
            }
        }
        
        // 隐藏三大板块，显示子区视图（只切换内容区域）
        const forumSections = document.getElementById('es-forum-sections');
        const subsectionView = document.getElementById('es-subsection-view');
        
        if (forumSections) {
            forumSections.style.display = 'none';
        }
        if (subsectionView) {
            subsectionView.style.display = 'block';
        }
        
        // 根据子区更新主题筛选按钮
        this.updateSubsectionThemes(subsection);
        
        // 加载帖子列表
        this.loadSubsectionPosts(subsection);
        
        // 绑定标签筛选事件和返回按钮
        this.bindSubsectionEvents();
        
        // 显示发帖按钮和刷新按钮（只在创作区和交流区显示，版务区需要管理员权限）
        const postBtn = document.getElementById('es-new-post-btn');
        const refreshBtn = document.getElementById('es-refresh-btn');
        
        if (postBtn) {
            const parentSection = subsectionConfig.parentSection;
            // 创作区和交流区：登录用户可发帖
            if (parentSection === 'creation' || parentSection === 'discussion') {
                if (this.isLoggedIn) {
                    postBtn.style.display = 'block';
                } else {
                    postBtn.style.display = 'none';
                }
            } 
            // 版务区：只有管理员可发帖
            else if (parentSection === 'affairs') {
                if (this.isLoggedIn && this.currentAccount?.isAdmin) {
                    postBtn.style.display = 'block';
                } else {
                    postBtn.style.display = 'none';
                }
            }
        }
        
        // 刷新按钮始终显示（在子区页面）
        if (refreshBtn) {
            refreshBtn.style.display = 'block';
        }
        
        vibrate();
    },

    /**
     * 渲染单个帖子列表项（统一使用版务区的卡片样式）
     */
    renderPostItem(post) {
        // 获取主题标签
        let themeTag = '';
        if (post.tags && post.tags.length > 0) {
            themeTag = post.tags[0]; // 使用第一个标签
        }
        
        // 生成页码显示
        const pageDisplay = this.generatePageDisplay(post.replyCount);
        
        // 板块图标和完结标识
        const sectionIcon = post.section === 'creation' ? '📃' : (post.section === 'discussion' ? '💭' : '');
        const statusTag = post.status === 'completed' ? '<span class="es-pinned-tag">完结</span>' : '';
        
        return `
            <div class="es-post-card" data-post-id="${post.id}">
                <div class="es-post-title-with-tag">
                    ${sectionIcon ? `<span class="es-pinned-tag">${sectionIcon}</span>` : ''}${statusTag}${themeTag ? `[${themeTag}]` : ''}${this.escapeHtml(post.title)}
                </div>
                <div class="es-post-preview-text">${this.escapeHtml((post.summary || post.content).substring(0, 80))}${(post.summary || post.content).length > 80 ? '...' : ''}</div>
                ${pageDisplay ? `<div class="es-post-pages">${pageDisplay}</div>` : ''}
            </div>
        `;
    },

    /**
     * 更新子区的主题筛选按钮
     */
    updateSubsectionThemes(subsection) {
        const themeContainer = document.querySelector('.es-tag-filter');
        if (!themeContainer) return;
        
        // 从该子区的帖子中收集所有tags
        const subsectionPosts = this.posts.filter(p => p.subsection === subsection);
        const existingTags = new Set();
        
        subsectionPosts.forEach(post => {
            if (post.tags && post.tags.length > 0) {
                post.tags.forEach(tag => existingTags.add(tag));
            }
        });
        
        // 生成标签云（如果有标签）
        if (existingTags.size > 0) {
            themeContainer.innerHTML = `
                <button class="es-tag-btn active" data-tag="all">全部</button>
                ${Array.from(existingTags).map(tag => 
                    `<button class="es-tag-btn" data-tag="${tag}">${tag}</button>`
                ).join('')}
            `;
        } else {
            // 没有标签时只显示"全部"
            themeContainer.innerHTML = `
                <button class="es-tag-btn active" data-tag="all">全部</button>
            `;
        }
    },

    /**
     * 返回板块列表（只切换内容区域）
     */
    backToForumSections() {
        const forumSections = document.getElementById('es-forum-sections');
        const subsectionView = document.getElementById('es-subsection-view');
        
        if (subsectionView) {
            subsectionView.style.display = 'none';
        }
        if (forumSections) {
            forumSections.style.display = 'block';
        }
        
        // 隐藏发帖按钮和刷新按钮
        const postBtn = document.getElementById('es-new-post-btn');
        const refreshBtn = document.getElementById('es-refresh-btn');
        
        if (postBtn) {
            postBtn.style.display = 'none';
        }
        if (refreshBtn) {
            refreshBtn.style.display = 'none';
        }
        
        this.currentSubsection = null;
        vibrate();
    },

    /**
     * 重置到主板块视图（退出app时调用）
     */
    resetToMainView() {
        const forumSections = document.getElementById('es-forum-sections');
        const subsectionView = document.getElementById('es-subsection-view');
        
        // 显示三大板块列表
        if (forumSections) {
            forumSections.style.display = 'block';
        }
        
        // 隐藏子版块视图
        if (subsectionView) {
            subsectionView.style.display = 'none';
        }
        
        // 隐藏发帖按钮和刷新按钮
        const postBtn = document.getElementById('es-new-post-btn');
        const refreshBtn = document.getElementById('es-refresh-btn');
        
        if (postBtn) {
            postBtn.style.display = 'none';
        }
        if (refreshBtn) {
            refreshBtn.style.display = 'none';
        }
        
        // 清除当前子版块状态
        this.currentSubsection = null;
        this.currentSubsectionPage = 1;
    },

    /**
     * 绑定子区相关事件
     */
    bindSubsectionEvents() {
        // 返回按钮
        const backBtn = document.getElementById('es-back-to-forum');
        if (backBtn) {
            // 移除旧的事件监听器
            const newBackBtn = backBtn.cloneNode(true);
            backBtn.parentNode.replaceChild(newBackBtn, backBtn);
            
            newBackBtn.addEventListener('click', () => {
                this.backToForumSections();
            });
        }
        
        // 版规折叠/展开
        const noticeToggle = document.getElementById('es-notice-toggle');
        const noticeContainer = document.querySelector('.es-subsection-notice');
        if (noticeToggle && noticeContainer) {
            noticeToggle.addEventListener('click', () => {
                noticeContainer.classList.toggle('collapsed');
                vibrate();
            });
        }
        
        // 标签筛选按钮
        this.bindTagFilterEvents();
        
        // 分页按钮事件
        this.bindSubsectionPaginationEvents();
    },

    /**
     * 更新子区页面的导航栏状态（已删除，不再需要）
     */

    /**
     * 加载子区帖子列表
     */
    loadSubsectionPosts(subsection, tag = 'all', page = 1) {
        const container = document.getElementById('es-subsection-posts');
        if (!container) return;
        
        // 保存当前页码
        this.currentSubsectionPage = page;
        
        // 筛选该子区的帖子
        let filteredPosts = this.posts.filter(post => post.subsection === subsection);
        
        // 按标签筛选
        if (tag !== 'all') {
            filteredPosts = filteredPosts.filter(post => 
                post.tags && post.tags.includes(tag)
            );
        }
        
        // 按时间倒序排序
        filteredPosts.sort((a, b) => b.timestamp - a.timestamp);
        
        if (filteredPosts.length === 0) {
            container.innerHTML = '<div class="es-empty-state">暂无帖子</div>';
            return;
        }
        
        // 计算分页
        const totalPages = Math.ceil(filteredPosts.length / this.SUBSECTION_POSTS_PER_PAGE);
        const startIndex = (page - 1) * this.SUBSECTION_POSTS_PER_PAGE;
        const endIndex = startIndex + this.SUBSECTION_POSTS_PER_PAGE;
        const currentPagePosts = filteredPosts.slice(startIndex, endIndex);
        
        // 渲染帖子列表（使用统一的卡片样式）
        container.innerHTML = currentPagePosts.map(post => this.renderPostItem(post)).join('');
        
        // 添加分页导航
        if (totalPages > 1) {
            container.innerHTML += this.renderSubsectionPagination(totalPages, page, filteredPosts.length);
        }
        
        // 绑定帖子点击事件
        container.querySelectorAll('.es-post-card').forEach(item => {
            item.addEventListener('click', () => {
                const postId = parseInt(item.dataset.postId);
                this.showPostDetail(postId);
            });
            
            // 页码点击事件
            const pagesDiv = item.querySelector('.es-post-pages');
            if (pagesDiv) {
                pagesDiv.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const target = e.target;
                    if (target.classList.contains('es-page-num')) {
                        vibrate();
                        const page = parseInt(target.dataset.page);
                        const postId = parseInt(item.dataset.postId);
                        this.showPostDetail(postId, page);
                    }
                });
            }
            
            // 添加双击操作事件（仅管理员）
            this.addDoubleClickEvent(item, () => {
                const postId = parseInt(item.dataset.postId);
                this.showPostActionModal('post', postId);
            });
        });
    },

    /**
     * 渲染子区分页导航
     */
    renderSubsectionPagination(totalPages, currentPage, totalPosts) {
        const pages = [];
        
        for (let i = 1; i <= totalPages; i++) {
            if (
                i === 1 ||
                i === totalPages ||
                (i >= currentPage - 2 && i <= currentPage + 2)
            ) {
                pages.push(i);
            } else if (pages[pages.length - 1] !== '...') {
                pages.push('...');
            }
        }
        
        return `
            <div class="es-pagination" data-total-posts="${totalPosts}">
                ${currentPage > 1 ? `<button class="es-page-btn" data-action="prev-subsection-page">« 上一页</button>` : ''}
                ${pages.map(p => {
                    if (p === '...') {
                        return '<span class="es-page-ellipsis">...</span>';
                    } else {
                        return `<button class="es-page-btn ${p === currentPage ? 'active' : ''}" data-subsection-page="${p}">${p}</button>`;
                    }
                }).join('')}
                ${currentPage < totalPages ? `<button class="es-page-btn" data-action="next-subsection-page">下一页 »</button>` : ''}
            </div>
        `;
    },

    /**
     * 绑定子区分页事件
     */
    bindSubsectionPaginationEvents() {
        const paginationBtns = document.querySelectorAll('.es-pagination .es-page-btn');
        
        paginationBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                vibrate();
                const action = btn.dataset.action;
                const page = btn.dataset.subsectionPage;
                const currentTag = document.querySelector('.es-tag-btn.active')?.dataset.tag || 'all';
                
                if (action === 'prev-subsection-page') {
                    this.loadSubsectionPosts(this.currentSubsection, currentTag, this.currentSubsectionPage - 1);
                    this.bindSubsectionPaginationEvents();
                } else if (action === 'next-subsection-page') {
                    this.loadSubsectionPosts(this.currentSubsection, currentTag, this.currentSubsectionPage + 1);
                    this.bindSubsectionPaginationEvents();
                } else if (page) {
                    this.loadSubsectionPosts(this.currentSubsection, currentTag, parseInt(page));
                    this.bindSubsectionPaginationEvents();
                }
                
                // 滚动到帖子列表顶部
                const subsectionView = document.getElementById('es-subsection-view');
                if (subsectionView) {
                    subsectionView.scrollTop = 0;
                }
            });
        });
    },

    /**
     * 绑定标签筛选事件
     */
    bindTagFilterEvents() {
        const tagBtns = document.querySelectorAll('.es-tag-btn');
        
        tagBtns.forEach(btn => {
            // 移除旧的事件监听器
            const newBtn = btn.cloneNode(true);
            btn.parentNode.replaceChild(newBtn, btn);
            
            newBtn.addEventListener('click', () => {
                vibrate();
                
                // 切换active状态
                document.querySelectorAll('.es-tag-btn').forEach(b => b.classList.remove('active'));
                newBtn.classList.add('active');
                
                // 重新加载帖子列表（重置到第1页）
                if (this.currentSubsection) {
                    const tag = newBtn.dataset.tag;
                    this.loadSubsectionPosts(this.currentSubsection, tag, 1);
                }
            });
        });
    },

    /**
     * 格式化详细时间（年-月-日 时:分）
     */
    formatTimeDetailed(timestamp) {
        const date = new Date(timestamp);
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        return `${year}-${month}-${day} ${hours}:${minutes}`;
    },

    /**
     * 显示回复表单
     */
    showReplyForm(floor = null, author = null, content = null) {
        const form = document.getElementById('es-reply-form');
        const quoteTag = document.getElementById('es-quote-tag');
        const quoteText = document.getElementById('es-quote-text');
        
        if (!form) return;
        
        // 设置引用信息
        if (floor && author && content) {
            this.currentQuote = {floor, author, content};
            if (quoteTag && quoteText) {
                quoteText.textContent = `引用 ${floor}楼 @${author}：${content.substring(0, 50)}${content.length > 50 ? '...' : ''}`;
                quoteTag.style.display = 'flex';
            }
        } else {
            this.currentQuote = null;
            if (quoteTag) {
                quoteTag.style.display = 'none';
            }
        }
        
        form.style.display = 'block';
        document.getElementById('es-reply-input')?.focus();
        
        // 延迟添加点击空白处关闭的监听，避免立即触发
        setTimeout(() => {
            this.addClickOutsideListener();
        }, 100);
    },

    /**
     * 取消引用
     */
    cancelQuote() {
        this.currentQuote = null;
        const quoteTag = document.getElementById('es-quote-tag');
        if (quoteTag) {
            quoteTag.style.display = 'none';
        }
    },

    /**
     * 隐藏回复表单
     */
    hideReplyForm() {
        const form = document.getElementById('es-reply-form');
        if (form) {
            form.style.display = 'none';
            const input = document.getElementById('es-reply-input');
            if (input) input.value = '';
        }
        // 清除引用
        this.currentQuote = null;
        const quoteTag = document.getElementById('es-quote-tag');
        if (quoteTag) {
            quoteTag.style.display = 'none';
        }
        // 恢复按钮状态
        document.querySelectorAll('.es-footer-btn.active').forEach(btn => {
            btn.classList.remove('active');
        });
        
        // 移除点击空白处的监听
        this.removeClickOutsideListener();
    },

    /**
     * 添加点击空白处关闭的监听
     */
    addClickOutsideListener() {
        if (this.clickOutsideHandler) return; // 避免重复添加
        
        this.clickOutsideHandler = (e) => {
            const form = document.getElementById('es-reply-form');
            if (!form || form.style.display === 'none') return;
            
            // 检查点击是否在表单外部
            if (!form.contains(e.target)) {
                this.hideReplyForm();
                vibrate();
            }
        };
        
        document.addEventListener('click', this.clickOutsideHandler);
    },

    /**
     * 移除点击空白处关闭的监听
     */
    removeClickOutsideListener() {
        if (this.clickOutsideHandler) {
            document.removeEventListener('click', this.clickOutsideHandler);
            this.clickOutsideHandler = null;
        }
    },

    /**
     * 切换收藏帖子
     */
    async toggleFavorPost(postId) {
        if (!this.currentAccount) {
            this.showToast('请先登录');
            return;
        }
        
        if (!this.currentAccount.favoredPosts) {
            this.currentAccount.favoredPosts = [];
        }
        
        const index = this.currentAccount.favoredPosts.indexOf(postId);
        if (index === -1) {
            this.currentAccount.favoredPosts.push(postId);
            this.showToast('已收藏');
        } else {
            this.currentAccount.favoredPosts.splice(index, 1);
            this.showToast('已取消收藏');
        }
        
        await this.saveAccounts();
        
        // 重新渲染详情页以更新按钮状态
        const post = this.posts.find(p => p.id === this.currentPostId);
        if (post) this.renderPostDetail(post);
    },

    /**
     * 点赞帖子
     */
    likePost(postId) {
        this.showToast('点赞成功');
        // TODO: 实现点赞逻辑
    },

    /**
     * 点赞回复
     */
    likeReply(postId, replyId) {
        this.showToast('点赞成功');
        // TODO: 实现点赞回复逻辑
    },

    /**
     * 显示投喂对话框
     */
    showGiftDialog(post) {
        this.showToast('投喂功能开发中');
        // TODO: 实现投喂功能
    },

    /**
     * 显示举报对话框
     */
    showReportDialog(postId, replyId) {
        const reportTypes = [
            '广告垃圾',
            '违规内容',
            '恶意灌水',
            '重复发帖',
            '其他'
        ];
        
        // TODO: 创建举报弹窗
        this.showToast('举报功能开发中');
    },

    /**
     * 过滤显示指定作者的内容
     */
    filterByAuthor(post, authorId) {
        const repliesList = document.getElementById('es-replies-list');
        if (!repliesList) return;
        
        const allReplies = repliesList.querySelectorAll('.es-reply-item');
        const isFiltering = repliesList.dataset.filterAuthor === authorId;
        
        if (isFiltering) {
            // 取消过滤，显示所有回复
            allReplies.forEach(item => item.style.display = 'block');
            repliesList.dataset.filterAuthor = '';
            this.showToast('已显示全部回复');
        } else {
            // 过滤显示该作者的回复
            allReplies.forEach(item => {
                if (item.dataset.authorId === authorId) {
                    item.style.display = 'block';
                } else {
                    item.style.display = 'none';
                }
            });
            repliesList.dataset.filterAuthor = authorId;
            this.showToast('只看该作者');
        }
    }
};

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    EndlessSummerManager.init();
});
