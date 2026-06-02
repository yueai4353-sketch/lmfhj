// ===== 遇见App相关代码 =====
// 从 script.js 分离的遇见功能代码
// 原始位置：script.js 第8742-12920行
// 包含：交友卡片、人设管理、世界书、微信搜索好友等功能

// 提取说明：
// 请从 script.js 复制以下代码块到此文件中的对应位置：
// 1. MeetManager (script.js 第8742-12178行)
// 2. WorldbookManager (script.js 第12179-12920行)

// ===== 请在此处粘贴 MeetManager 代码 =====
const MeetManager = {
    cards: [], // 当前轮次的交友卡片
    currentCardIndex: 0, // 当前显示的卡片索引
    customPersonas: [], // 自己编写的人设
    likedPersonas: [], // 喜欢的人设（来自交友卡片）
    isSavingPersona: false, // 防止重复保存人设
    isGeneratingCards: false, // 防止重复生成卡片
    
    async init() {
        // 清除旧的测试数据（一次性清除，仅在首次加载时执行）
        // 【重要】此逻辑仅用于清理旧版本的测试数据，不会清除用户的聊天记录
        const dataCleared = await AppDB.appSettings.get('initial_data_cleared_v1');
        if (!dataCleared) {
            console.log('[MeetManager] 首次初始化，清理旧版测试数据...');
            // 清空 IndexedDB 旧版测试数据（不包括聊天记录！）
            await AppDB.contacts.clear();
            await AppDB.friendRequests.clear();
            await AppDB.groupChats.clear();
            await AppDB.contactTags.clear();
            await AppDB.moments.clear();
            await AppDB.pinnedChats.clear();
            await AppDB.contactSettings.clear();
            
            // 【安全改进】不再清除聊天记录！
            // 聊天记录是用户的重要数据，只有在用户主动清除或导入新数据时才清空
            // 原代码: if (typeof ChatDB !== 'undefined') { await ChatDB.messages.clear(); }
            
            await AppDB.appSettings.put({ key: 'initial_data_cleared_v1', value: true });
            console.log('[MeetManager] 初始化完成，已设置安全标志');
        }
        
        // 重置内存数据
        this.cards = [];
        this.currentCardIndex = 0;
        this.customPersonas = [];
        this.likedPersonas = [];
        
        await this.loadCustomPersonas();
        
        // ===== 安全网：人设数据自动恢复 =====
        // 场景：APK更新后personas表意外丢失，但contacts表中的persona副本还在
        // 条件：personas表完全为空 且 contacts表中存在可恢复的人设数据
        if (this.customPersonas.length === 0) {
            try {
                const allContacts = await AppDB.contacts.toArray();
                const recoverable = allContacts.filter(c => 
                    c.persona && !c.personaDeleted && c.persona.id
                );
                if (recoverable.length > 0) {
                    console.log(`[MeetManager] 检测到人设表为空但联系人中存在人设数据，自动恢复 ${recoverable.length} 个人设...`);
                    for (const c of recoverable) {
                        await AppDB.personas.put(c.persona);
                    }
                    await this.loadCustomPersonas();
                    console.log(`[MeetManager] 人设自动恢复完成，共恢复 ${this.customPersonas.length} 个`);
                }
            } catch (err) {
                console.error('[MeetManager] 人设自动恢复失败:', err);
            }
        }
        
        await this.loadLikedPersonas();
        this.bindEvents();
        this.bindCreatePageEvents();
        this.bindAIPersonaPageEvents();
        this.initSearchFeature();
        await this.initWechatMeProfile();
        await this.renderWechatContacts();
        // 注意：聊天列表由 ChatManager.renderWechatChatList 渲染，避免重复绑定事件
        
        // 显示初始提示
        this.showInitialHint();
    },
    
    showInitialHint() {
        // 确保自定义人设列表显示占位符
        const customList = document.getElementById('custom-personas-list');
        if (customList && this.customPersonas.length === 0) {
            customList.innerHTML = `
                <div class="saved-persona-placeholder">
                    <div class="placeholder-text">暂无自定义人设</div>
                    <div class="placeholder-hint">点击左侧+号创建</div>
                </div>
            `;
        }
        
        // 确保喜欢的人设列表显示占位符
        const likedList = document.getElementById('liked-personas-list');
        if (likedList && this.likedPersonas.length === 0) {
            likedList.innerHTML = `
                <div class="liked-persona-placeholder">
                    <div class="placeholder-text">暂无喜欢的人设</div>
                    <div class="placeholder-hint">点击下方卡片♥收藏</div>
                </div>
            `;
        }
        
        // 确保交友卡片区域显示初始提示
        const cardsContainer = document.getElementById('meet-cards-container');
        if (cardsContainer && this.cards.length === 0) {
            cardsContainer.innerHTML = `
                <div class="no-cards-hint">
                    <div class="hint-icon">🎲</div>
                    <div class="hint-text">点击右上角刷新按钮</div>
                    <div class="hint-subtext">生成AI交友卡片</div>
                </div>
            `;
        }
    },
    
    bindEvents() {
        // 刷新按钮 - 生成新卡片
        document.getElementById('refresh-meet-btn').addEventListener('click', () => {
            this.generateCards();
            vibrate();
        });
        
        // 创建人设区域点击
        document.getElementById('create-persona-box').addEventListener('click', () => {
            this.clearCreateForm(); // 清空表单，确保是新建模式
            this.openPersonaCreator();
            vibrate();
        });
        
        // 注意：like/pass 按钮事件在 renderCurrentCard() 中动态绑定
        // 使用直接绑定而非事件委托，以便利用 { once: true } 和 disabled 防止重复点击
    },
    
    // 生成5-9个交友卡片
    async generateCards() {
        // 防止重复生成
        if (this.isGeneratingCards) {
            console.log('generateCards: 正在生成中');
            return;
        }
        this.isGeneratingCards = true;
        
        const btn = document.getElementById('refresh-meet-btn');
        btn.style.pointerEvents = 'none';
        btn.style.opacity = '0.6';
        
        try {
            const config = await SettingsManager.getAiConfig();
            if (!config.apiUrl || !config.apiKey) {
                // 未配置API时，提示用户配置
                alert('请先在设置页面配置AI API\n\n路径：主屏幕 → 设置 → AI配置');
                return;
            }
            const count = 5 + Math.floor(Math.random() * 5); // 5-9个
            
            // 获取用户城市信息
            const userCityData = window.getUserPersonaWithCity ? await window.getUserPersonaWithCity() : { persona: {}, cityInfo: '', fullInfo: '' };
            const userCityRecord = await AppDB.appSettings.get('my_city');
            const userClimateRecord = await AppDB.appSettings.get('my_climate_desc');
            const userCity = userCityRecord?.value || '';
            const userClimate = userClimateRecord?.value || '';
            
            let cityContext = '';
            if (userCity && userCity !== '---') {
                cityContext = `\n\n用户所在城市：${userCity}`;
                if (userClimate) {
                    cityContext += `（气候：${userClimate}）`;
                }
                cityContext += `\n请优先生成同城或附近地区的角色，地域特色要符合当地文化。`;
            }
            
            // 添加时间上下文
            const currentDate = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const dateStr = currentDate.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
            const hour = currentDate.getHours();
            let timeOfDay = '';
            if (hour < 6) timeOfDay = '凌晨';
            else if (hour < 9) timeOfDay = '早上';
            else if (hour < 12) timeOfDay = '上午';
            else if (hour < 14) timeOfDay = '中午';
            else if (hour < 18) timeOfDay = '下午';
            else if (hour < 23) timeOfDay = '晚上';
            else timeOfDay = '深夜';
            
            const timeContext = `\n当前时间：${dateStr} (${timeOfDay})，请生成符合当前季节和时间段的角色。`;
            
            const prompt = `请生成${count}个交友卡片数据，每个包含一个角色的基本信息。${cityContext}${timeContext}

要求：
1. 场景多样化（学生、职场、艺术家、运动员等）
2. 性格鲜明，有特点
3. 兴趣爱好真实丰富
4. 简介要吸引人且真实

返回JSON格式：
[
  {
    "name": "李思思",
    "age": 24,
    "location": "上海",
    "tags": ["咖啡", "摄影", "旅行"],
    "bio": "喜欢用镜头记录生活的点滴",
    "detailedBio": "我是一名自由摄影师，热爱咖啡和旅行。周末常去各种咖啡馆探店，用相机捕捉城市的美好瞬间。希望遇到同样热爱生活的朋友。",
    "personality": "开朗、细腻、有艺术感",
    "interests": "摄影、咖啡文化、旅行探索、独立音乐"
  }
]

只返回JSON数组，不要其他内容。`;
            
            const response = await window.callApiViaBridge(config.apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: config.modelName,
                    messages: [{ role: 'user', content: prompt }],
                    temperature: config.temperature || 0.7
                })
            });
            
            if (!response.ok) {
                const errText = await response.text().catch(() => response.statusText);
                throw new Error(`API请求失败 (HTTP ${response.status}): ${errText}`);
            }
            
            const data = await response.json();
            const content = data.choices[0].message.content.trim();
            
            // 提取JSON
            let jsonStr = content;
            const jsonMatch = content.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                jsonStr = jsonMatch[0];
            }
            
            this.cards = JSON.parse(jsonStr);
            this.currentCardIndex = 0;
            this.renderCurrentCard();
            
        } catch (error) {
            console.error('生成卡片失败:', error);
            alert('生成卡片失败: ' + error.message);
        } finally {
            btn.style.pointerEvents = '';
            btn.style.opacity = '1';
            this.isGeneratingCards = false;
        }
    },
    
    // 渲染当前卡片
    renderCurrentCard() {
        const container = document.getElementById('meet-cards-container');
        
        if (this.cards.length === 0 || this.currentCardIndex >= this.cards.length) {
            container.innerHTML = `
                <div class="no-cards-hint">
                    <div class="hint-icon">🎉</div>
                    <div class="hint-text">本轮卡片已看完</div>
                    <div class="hint-subtext">点击刷新生成新的卡片</div>
                </div>
            `;
            return;
        }
        
        const card = this.cards[this.currentCardIndex];
        container.innerHTML = `
            <div class="profile-card" data-card-index="${this.currentCardIndex}">
                <div class="profile-photo icon-line icon-user-large"></div>
                <div class="profile-name">${card.name}</div>
                <div class="profile-info">${card.age}岁 · ${card.location}</div>
                <div class="profile-tags">
                    ${card.tags.map(tag => `<span class="tag">${tag}</span>`).join('')}
                </div>
                <div class="profile-bio">${card.bio}</div>
                <div class="action-buttons">
                    <button class="action-btn pass-btn">×</button>
                    <button class="action-btn like-btn">♥</button>
                </div>
            </div>
        `;
        
        // 绑定卡片点击事件
        const profileCard = container.querySelector('.profile-card');
        if (profileCard) {
            profileCard.addEventListener('click', (e) => {
                // 避免点击按钮时触发
                if (e.target.classList.contains('action-btn')) return;
                this.showPersonaPreview(card);
            });
        }
        
        // 绑定按钮事件
        const likeBtn = container.querySelector('.like-btn');
        const passBtn = container.querySelector('.pass-btn');
        
        if (likeBtn) {
            likeBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // 阻止事件冒泡
                likeBtn.disabled = true; // 禁用按钮防止重复点击
                this.handleLike();
            }, { once: true }); // 只触发一次
        }
        
        if (passBtn) {
            passBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // 阻止事件冒泡
                passBtn.disabled = true; // 禁用按钮防止重复点击
                this.handlePass();
            }, { once: true }); // 只触发一次
        }
    },
    
    // 显示人设预览弹窗
    showPersonaPreview(card) {
        const modal = document.getElementById('ai-persona-preview-modal');
        const content = document.getElementById('ai-preview-content');
        
        if (!modal || !content) return;
        
        // 组合完整的人设描述
        const fullDescription = `${card.age}岁，${card.location}。${card.detailedBio || card.bio}

性格：${card.personality}
兴趣爱好：${card.interests}`;
        
        // 显示简单介绍 - 姓名和完整人设描述
        content.innerHTML = `
            <div class="ai-preview-name">${card.name}</div>
            <div class="ai-preview-bio">${fullDescription}</div>
        `;
        
        modal.style.display = 'flex';
        vibrate();
        
        // 点击空白处关闭
        modal.onclick = (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
                vibrate();
            }
        };
    },
    
    // 处理喜欢 - 添加到喜欢人设待选区
    handleLike() {
        if (this.currentCardIndex >= this.cards.length) return;
        
        const card = this.cards[this.currentCardIndex];
        
        // 检查是否已收藏
        const exists = this.likedPersonas.find(p => 
            p.name === card.name && p.age === card.age && p.location === card.location
        );
        
        if (exists) {
            alert('已经收藏过这个人设了！');
            this.currentCardIndex++;
            this.renderCurrentCard();
            return;
        }
        
        // 添加到喜欢的人设列表
        this.likedPersonas.push({...card, likedAt: Date.now()});
        this.saveLikedPersonas();
        this.renderLikedPersonas();
        
        vibrate();
        
        // 切换到下一张
        this.currentCardIndex++;
        this.renderCurrentCard();
    },
    
    // 处理拒绝 - 切换下一张
    handlePass() {
        if (this.currentCardIndex >= this.cards.length) return;
        
        vibrate();
        
        this.currentCardIndex++;
        this.renderCurrentCard();
    },
    
    // 打开人设创建器
    openPersonaCreator() {
        const currentPage = document.querySelector('.page.active');
        const createPage = document.getElementById('create-persona');
        
        if (createPage && currentPage) {
            // 当前页面滑动到左边
            currentPage.classList.remove('active');
            currentPage.classList.add('slide-out');
            
            // 新页面从右边滑入
            createPage.classList.add('slide-from-right');
            setTimeout(() => {
                createPage.classList.remove('slide-from-right');
                createPage.classList.add('slide-in', 'active');
            }, 10);
        }
        
        // 推入导航历史
        NavigationManager.push('create-persona');
        
        // 根据编辑模式显示/隐藏删除按钮
        const deleteBtn = document.getElementById('delete-persona-btn');
        if (deleteBtn) {
            if (this.currentEditingIndex === undefined || this.currentEditingIndex === null) {
                // 新建模式：隐藏删除按钮
                deleteBtn.style.display = 'none';
                
                // 新建模式下加载世界书列表（使用null作为ID）
                WorldbookManager.loadPersonaWorldbooks(null);
            }
            // 编辑模式：保持显示状态（已在editCustomPersona中设置）
        }
        
        vibrate();
    },
    
    // 绑定创建页面事件
    bindCreatePageEvents() {
        // 返回按钮 - 阻止冒泡，避免与通用返回逻辑冲突
        const backBtn = document.getElementById('back-from-create');
        if (backBtn) {
            backBtn.addEventListener('click', (e) => {
                e.stopPropagation(); // 阻止事件冒泡
                this.returnToMeet();
                vibrate();
            });
        }
        
        // 模式开关
        document.getElementById('persona-mode-toggle').addEventListener('change', (e) => {
            const simpleMode = document.getElementById('simple-mode');
            const detailedMode = document.getElementById('detailed-mode');
            
            if (e.target.checked) {
                simpleMode.style.display = 'none';
                detailedMode.style.display = 'block';
            } else {
                simpleMode.style.display = 'block';
                detailedMode.style.display = 'none';
            }
            vibrate();
        });
        
        // 取消按钮
        document.getElementById('cancel-create-btn').addEventListener('click', () => {
            this.returnToMeet();
            vibrate();
        });
        
        // 保存按钮
        document.getElementById('save-create-btn').addEventListener('click', () => {
            this.saveCustomPersona();
            vibrate();
        });
        
        // 删除按钮
        const deleteBtn = document.getElementById('delete-persona-btn');
        if (deleteBtn) {
        // 调试日志已移除
            deleteBtn.addEventListener('click', () => {
        // 调试日志已移除
                this.deleteCustomPersona();
                vibrate();
            });
        } else {
            console.error('找不到删除按钮元素');
        }
        
        // 面具人设启用开关
        document.getElementById('mask-persona-toggle').addEventListener('change', (e) => {
            const maskModeSection = document.getElementById('mask-mode-section');
            const maskSimpleMode = document.getElementById('mask-simple-mode');
            const maskDetailedMode = document.getElementById('mask-detailed-mode');
            const maskRelSection = document.getElementById('mask-relationship-entry-section');

            if (e.target.checked) {
                maskModeSection.style.display = 'block';
                const maskModeToggle = document.getElementById('mask-mode-toggle');
                if (maskModeToggle.checked) {
                    maskSimpleMode.style.display = 'none';
                    maskDetailedMode.style.display = 'block';
                } else {
                    maskSimpleMode.style.display = 'block';
                    maskDetailedMode.style.display = 'none';
                }
                // 编辑已有人设时才显示面具关系网入口
                if (maskRelSection && this.currentEditingIndex !== null && this.currentEditingIndex >= 0) {
                    maskRelSection.style.display = '';
                    this.loadMaskRelationshipCount();
                }
            } else {
                maskModeSection.style.display = 'none';
                maskSimpleMode.style.display = 'none';
                maskDetailedMode.style.display = 'none';
                if (maskRelSection) maskRelSection.style.display = 'none';
            }
            vibrate();
        });
        
        // 地区输入框监听
        const regionInput = document.getElementById('persona-region');
        const distanceSection = document.getElementById('persona-distance-section');
        if (regionInput && distanceSection) {
            regionInput.addEventListener('input', async () => {
                const regionValue = regionInput.value.trim();
                const userCityRecord = await AppDB.appSettings.get('my_city');
                const userCity = userCityRecord?.value || '';
                
                // 如果填写了地区且不为空，显示距离输入框
                if (regionValue && regionValue !== userCity) {
                    distanceSection.style.display = 'block';
                } else {
                    distanceSection.style.display = 'none';
                    document.getElementById('persona-distance').value = '';
                }
            });
        }
        
        // 头像上传功能
        this.initAvatarUpload();
        // 我的绑定头像上传功能（独立于面具）
        this.initMyBoundAvatarUpload();

        // 面具模式开关（简单/详细）
        document.getElementById('mask-mode-toggle').addEventListener('change', (e) => {
            const maskSimpleMode = document.getElementById('mask-simple-mode');
            const maskDetailedMode = document.getElementById('mask-detailed-mode');
            
            if (e.target.checked) {
                maskSimpleMode.style.display = 'none';
                maskDetailedMode.style.display = 'block';
            } else {
                maskSimpleMode.style.display = 'block';
                maskDetailedMode.style.display = 'none';
            }
            vibrate();
        });
        
        // 监听页面离开，自动清空表单
        const createPage = document.getElementById('create-persona');
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.attributeName === 'style') {
                    const display = createPage.style.display;
                    if (display === 'none' || !display) {
                        this.clearCreateForm();
                    }
                }
            });
        });
        observer.observe(createPage, { attributes: true });
        
        // 关系网入口按钮
        const relEntryBtn = document.getElementById('persona-relationship-btn');
        if (relEntryBtn) {
            relEntryBtn.addEventListener('click', () => {
                vibrate();
                if (this.currentEditingIndex === null || this.currentEditingIndex === undefined || this.currentEditingIndex < 0) return;
                const persona = this.customPersonas[this.currentEditingIndex];
                if (!persona) return;
                RelationshipManager.openRelationshipList('persona', persona.id, persona.wechatName || persona.name);
            });
        }

        // 面具关系网入口按钮
        const maskRelBtn = document.getElementById('mask-relationship-btn');
        if (maskRelBtn) {
            maskRelBtn.addEventListener('click', () => {
                vibrate();
                if (this.currentEditingIndex === null || this.currentEditingIndex === undefined || this.currentEditingIndex < 0) return;
                const persona = this.customPersonas[this.currentEditingIndex];
                if (!persona) return;
                const maskName = document.getElementById('mask-simple-name')?.value?.trim()
                    || document.getElementById('mask-detailed-name')?.value?.trim()
                    || '面具身份';
                RelationshipManager.openRelationshipList('mask', persona.id, maskName);
            });
        }
    },
    
    // 绑定AI人设页面事件
    bindAIPersonaPageEvents() {
        // 返回按钮
        const backBtn = document.getElementById('back-from-ai-persona');
        if (backBtn) {
            backBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.returnToMeetFromAIPersona();
                vibrate();
            });
        }
        
        // 取消按钮
        const cancelBtn = document.getElementById('cancel-ai-persona-btn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                this.returnToMeetFromAIPersona();
                vibrate();
            });
        }
        
        // 保存按钮
        const saveBtn = document.getElementById('save-ai-persona-btn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                this.saveAIPersona();
                vibrate();
            });
        }
        
        // 面具人设启用开关
        const maskToggle = document.getElementById('ai-mask-persona-toggle');
        if (maskToggle) {
            maskToggle.addEventListener('change', (e) => {
                const maskModeSection = document.getElementById('ai-mask-mode-section');
                const maskSimpleMode = document.getElementById('ai-mask-simple-mode');
                const maskDetailedMode = document.getElementById('ai-mask-detailed-mode');
                
                if (e.target.checked) {
                    maskModeSection.style.display = 'block';
                    const maskModeToggle = document.getElementById('ai-mask-mode-toggle');
                    if (maskModeToggle.checked) {
                        maskSimpleMode.style.display = 'none';
                        maskDetailedMode.style.display = 'block';
                    } else {
                        maskSimpleMode.style.display = 'block';
                        maskDetailedMode.style.display = 'none';
                    }
                } else {
                    maskModeSection.style.display = 'none';
                    maskSimpleMode.style.display = 'none';
                    maskDetailedMode.style.display = 'none';
                }
                vibrate();
            });
        }
        
        // 面具模式开关
        const maskModeToggle = document.getElementById('ai-mask-mode-toggle');
        if (maskModeToggle) {
            maskModeToggle.addEventListener('change', (e) => {
                const maskSimpleMode = document.getElementById('ai-mask-simple-mode');
                const maskDetailedMode = document.getElementById('ai-mask-detailed-mode');
                
                if (e.target.checked) {
                    maskSimpleMode.style.display = 'none';
                    maskDetailedMode.style.display = 'block';
                } else {
                    maskSimpleMode.style.display = 'block';
                    maskDetailedMode.style.display = 'none';
                }
                vibrate();
            });
        }
        
        // 地区输入框监听
        const regionInput = document.getElementById('ai-persona-region');
        const distanceSection = document.getElementById('ai-persona-distance-section');
        if (regionInput && distanceSection) {
            regionInput.addEventListener('input', async () => {
                const regionValue = regionInput.value.trim();
                const userCityRecord = await AppDB.appSettings.get('my_city');
                const userCity = userCityRecord?.value || '';
                
                if (regionValue && regionValue !== userCity) {
                    distanceSection.style.display = 'block';
                } else {
                    distanceSection.style.display = 'none';
                    document.getElementById('ai-persona-distance').value = '';
                }
            });
        }
    },
    
    // 从AI人设页面返回遇见页
    returnToMeetFromAIPersona() {
        const aiPersonaPage = document.getElementById('ai-persona-detail');
        
        if (NavigationManager.current() === 'ai-persona-detail') {
            NavigationManager.pop();
        }
        const previousPageId = NavigationManager.current() || 'meet';
        const targetPage = document.getElementById(previousPageId);
        
        if (aiPersonaPage && targetPage) {
            aiPersonaPage.classList.remove('active', 'slide-in');
            aiPersonaPage.classList.add('slide-out-right');
            
            targetPage.classList.remove('slide-out');
            targetPage.classList.add('slide-in-reverse', 'active');
        }
        
        // 重置状态标记
        this.isViewingAIPersona = false;
        this.isEditingAIPersona = false;
        this.currentEditingLikedIndex = null;
        
        // 隐藏编辑按钮
        const editBtn = document.getElementById('ai-persona-edit-btn');
        if (editBtn) {
            editBtn.style.display = 'none';
        }
    },
    
    // 保存AI人设
    saveAIPersona() {
        if (this.currentEditingLikedIndex === null) {
            alert('找不到正在编辑的人设');
            return;
        }
        
        const likedPersona = this.likedPersonas[this.currentEditingLikedIndex];
        
        // 获取所有表单数据
        const wechatName = document.getElementById('ai-persona-wechat-name').value.trim();
        const wechatId = document.getElementById('ai-persona-wechat-id').value.trim();
        const friendRequestEnabled = document.getElementById('ai-friend-request-toggle').checked;
        
        const persona = {
            name: document.getElementById('ai-detailed-name').value.trim(),
            gender: document.getElementById('ai-detailed-gender').value.trim(),
            age: document.getElementById('ai-detailed-age').value.trim(),
            birthday: document.getElementById('ai-detailed-birthday').value.trim(),
            identity: document.getElementById('ai-detailed-identity').value.trim(),
            nickname: document.getElementById('ai-detailed-nickname').value.trim(),
            personality: document.getElementById('ai-detailed-personality').value.trim(),
            appearance: document.getElementById('ai-detailed-appearance').value.trim(),
            relationship: document.getElementById('ai-detailed-relationship').value.trim(),
            communication_style: document.getElementById('ai-detailed-communication').value.trim(),
            lifestyle: document.getElementById('ai-detailed-lifestyle').value.trim(),
            background: document.getElementById('ai-detailed-background').value.trim(),
            nsfw_info: document.getElementById('ai-detailed-sexual').value.trim(),
            wechatName: wechatName,
            wechatId: wechatId,
            signature: document.getElementById('ai-persona-signature').value.trim(),
            region: document.getElementById('ai-persona-region').value.trim(),
            distance: document.getElementById('ai-persona-distance').value.trim()
        };
        
        if (!persona.name) {
            alert('请填写姓名');
            return;
        }
        
        // 判断是第一次保存还是再次编辑
        if (!likedPersona.isSaved) {
            // 第一次保存 - 锁定微信号并标记为已保存
            likedPersona.isSaved = true;
            likedPersona.savedWechatId = wechatId;
            likedPersona.savedPersona = persona;
            
            // 保存到localStorage
            this.saveLikedPersonas();
            
            // 刷新喜欢的人设列表
            this.renderLikedPersonas();
            
            // 如果开启了好友申请功能，AI主动发送好友申请
            if (friendRequestEnabled && wechatId) {
                setTimeout(() => {
                    this.sendAIFriendRequest(persona);
                }, 1000);
            }
            
            alert('保存成功！微信号已锁定为唯一标识');
        } else {
            // 再次编辑 - 只更新人设信息，微信号不变
            likedPersona.savedPersona = persona;
            
            // 保存到localStorage
            this.saveLikedPersonas();
            
            // 刷新喜欢的人设列表
            this.renderLikedPersonas();
            
            alert('人设已更新！微信号保持不变');
        }
        
        // 返回遇见页
        this.returnToMeetFromAIPersona();
    },
    
    // 返回遇见页
    returnToMeet() {
        const createPage = document.getElementById('create-persona');
        
        // 从导航历史获取上一页
        if (NavigationManager.current() === 'create-persona') {
            NavigationManager.pop();
        }
        const previousPageId = NavigationManager.current() || 'meet';
        const targetPage = document.getElementById(previousPageId);
        
        if (createPage && targetPage) {
            // 当前页面滑动到右边
            createPage.classList.remove('active', 'slide-in');
            createPage.classList.add('slide-from-right');
            
            // 上一页从左边滑回
            targetPage.classList.remove('slide-out');
            targetPage.classList.add('slide-in', 'active');
            
            // 清理样式
            setTimeout(() => {
                createPage.classList.remove('slide-from-right');
            }, 300);
        }
        
        this.clearCreateForm();
        
        // 清空编辑索引
        this.currentEditingIndex = null;
    },
    
    // 初始化头像上传功能
    initAvatarUpload() {
        const avatarPreview = document.getElementById('persona-avatar-preview');
        const modal = document.getElementById('persona-avatar-modal');
        const closeBtn = document.getElementById('persona-avatar-modal-close');
        const fileOption = document.getElementById('persona-avatar-file-option');
        const urlOption = document.getElementById('persona-avatar-url-option');
        const fileInput = document.getElementById('persona-avatar-file');
        
        if (!avatarPreview || !modal || !closeBtn || !fileOption || !urlOption || !fileInput) return;
        
        // 点击头像打开弹窗
        avatarPreview.addEventListener('click', () => {
            modal.style.display = 'flex';
            vibrate();
        });
        
        // 关闭弹窗
        closeBtn.addEventListener('click', () => {
            modal.style.display = 'none';
            vibrate();
        });
        
        // 点击背景关闭
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        });
        
        // 本地文件选项
        fileOption.addEventListener('click', () => {
            fileInput.click();
            modal.style.display = 'none';
            vibrate();
        });
        
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                const self = this;
                compressImageFile(file, 800, 0.8).then(dataUrl => {
                    self.setPersonaAvatar(dataUrl);
                }).catch(() => {
                    const reader = new FileReader();
                    reader.onload = (event) => { self.setPersonaAvatar(event.target.result); };
                    reader.readAsDataURL(file);
                });
            }
        });
        
        // 网络URL选项
        urlOption.addEventListener('click', () => {
            modal.style.display = 'none';
            setTimeout(() => {
                const url = prompt('请输入图片URL地址：');
                if (url && url.trim()) {
                    this.setPersonaAvatar(url.trim());
                }
            }, 100);
            vibrate();
        });
    },

    // 初始化「我的绑定头像」上传（与面具开关无关，独立绑定到此人设卡）
    initMyBoundAvatarUpload() {
        const preview = document.getElementById('my-bound-avatar-preview');
        const modal   = document.getElementById('my-bound-avatar-modal');
        const closeBtn= document.getElementById('my-bound-avatar-modal-close');
        const fileOpt = document.getElementById('my-bound-avatar-file-option');
        const urlOpt  = document.getElementById('my-bound-avatar-url-option');
        const fileInp = document.getElementById('my-bound-avatar-file');
        if (!preview || !modal || !closeBtn || !fileOpt || !urlOpt || !fileInp) return;

        preview.addEventListener('click', () => { modal.style.display = 'flex'; vibrate(); });
        closeBtn.addEventListener('click', () => { modal.style.display = 'none'; vibrate(); });
        modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });

        fileOpt.addEventListener('click', () => { fileInp.click(); modal.style.display = 'none'; vibrate(); });
        fileInp.addEventListener('change', (e) => {
            const file = e.target.files[0]; if (!file) return;
            const self = this;
            compressImageFile(file, 800, 0.8)
                .then(dataUrl => self.setMyBoundAvatar(dataUrl))
                .catch(() => {
                    const reader = new FileReader();
                    reader.onload = (ev) => self.setMyBoundAvatar(ev.target.result);
                    reader.readAsDataURL(file);
                });
        });

        urlOpt.addEventListener('click', () => {
            modal.style.display = 'none';
            setTimeout(() => {
                const url = prompt('请输入图片URL地址：');
                if (url && url.trim()) this.setMyBoundAvatar(url.trim());
            }, 100);
            vibrate();
        });
    },

    async setMyBoundAvatar(src) {
        const preview = document.getElementById('my-bound-avatar-preview');
        if (preview) preview.innerHTML = `<img src="${src}" alt="我的绑定头像">`;
        this.currentMyBoundAvatarData = src;
        this.currentMyBoundAvatarPath = null;
    },

    clearMyBoundAvatar() {
        const preview = document.getElementById('my-bound-avatar-preview');
        const fileInput = document.getElementById('my-bound-avatar-file');
        if (preview) {
            preview.innerHTML = `
                <svg width="60" height="60" viewBox="0 0 60 60" fill="none">
                    <rect width="60" height="60" rx="8" fill="#E5E5E5"/>
                    <path d="M30 28C33.3137 28 36 25.3137 36 22C36 18.6863 33.3137 16 30 16C26.6863 16 24 18.6863 24 22C24 25.3137 26.6863 28 30 28Z" fill="#999"/>
                    <path d="M42 44C42 37.3726 36.6274 32 30 32C23.3726 32 18 37.3726 18 44" stroke="#999" stroke-width="3" stroke-linecap="round"/>
                </svg>
            `;
        }
        if (fileInput) fileInput.value = '';
        this.currentMyBoundAvatarData = null;
        this.currentMyBoundAvatarPath = null;
    },

    // 设置人设头像
    async setPersonaAvatar(src) {
        const preview = document.getElementById('persona-avatar-preview');
        
        if (preview) {
            preview.innerHTML = `<img src="${src}" alt="头像">`;
        }
        
        // 临时存储头像数据
        this.currentAvatarData = src;
        this.currentAvatarPath = null;
    },
    
    // 清除人设头像
    clearPersonaAvatar() {
        const preview = document.getElementById('persona-avatar-preview');
        const fileInput = document.getElementById('persona-avatar-file');
        
        if (preview) {
            preview.innerHTML = `
                <svg width="60" height="60" viewBox="0 0 60 60" fill="none">
                    <rect width="60" height="60" rx="8" fill="#E5E5E5"/>
                    <path d="M30 28C33.3137 28 36 25.3137 36 22C36 18.6863 33.3137 16 30 16C26.6863 16 24 18.6863 24 22C24 25.3137 26.6863 28 30 28Z" fill="#999"/>
                    <path d="M42 44C42 37.3726 36.6274 32 30 32C23.3726 32 18 37.3726 18 44" stroke="#999" stroke-width="3" stroke-linecap="round"/>
                </svg>
            `;
        }
        
        if (fileInput) {
            fileInput.value = '';
        }
        
        this.currentAvatarData = null;
        this.currentAvatarPath = null;
        this._tempAvatarBase64 = null;
    },
    
    // 保存自定义人设
    async saveCustomPersona() {
        // 防止重复保存
        if (this.isSavingPersona) {
            console.log('saveCustomPersona: 正在保存中');
            return;
        }
        this.isSavingPersona = true;
        
        try {
            const modeToggle = document.getElementById('persona-mode-toggle');
            const wechatName = document.getElementById('persona-wechat-name').value.trim();
            const wechatId = document.getElementById('persona-wechat-id').value.trim();
            const regionInput = document.getElementById('persona-region').value.trim();
            const signatureInput = document.getElementById('persona-signature').value.trim();
            const distanceInput = document.getElementById('persona-distance').value.trim();
            const friendRequestEnabled = document.getElementById('friend-request-toggle').checked;
        
        // 处理地区信息
        const userCityRecord = await AppDB.appSettings.get('my_city');
        const userCity = userCityRecord?.value || '';
        const region = regionInput || userCity;
        const isRemote = regionInput && regionInput !== userCity;
        const distance = isRemote ? distanceInput : '';
        
        let persona = {};
        
        if (modeToggle.checked) {
            // 详细模式
            persona = {
                name: document.getElementById('detailed-name').value.trim(),
                gender: document.getElementById('detailed-gender').value.trim(),
                age: document.getElementById('detailed-age').value.trim(),
                birthday: document.getElementById('detailed-birthday').value.trim(),
                identity: document.getElementById('detailed-identity').value.trim(),
                nickname: document.getElementById('detailed-nickname').value.trim(),
                personality: document.getElementById('detailed-personality').value.trim(),
                appearance: document.getElementById('detailed-appearance').value.trim(),
                relationship: document.getElementById('detailed-relationship').value.trim(),
                communication_style: document.getElementById('detailed-communication').value.trim(),
                lifestyle: document.getElementById('detailed-lifestyle').value.trim(),
                background: document.getElementById('detailed-background').value.trim(),
                nsfw_info: document.getElementById('detailed-sexual').value.trim(),
                mode: 'detailed'
            };
            
            if (!persona.name) {
                alert('请填写姓名');
                return;
            }
        } else {
            // 简单模式
            const name = document.getElementById('simple-name').value.trim();
            const description = document.getElementById('simple-description').value.trim();
            
            if (!name || !description) {
                alert('请填写姓名和人设描述');
                return;
            }
            
            persona = {
                name: name,
                bio: description,
                mode: 'simple'
            };
        }
        
        // 添加微信昵称
        if (wechatName) {
            persona.wechatName = wechatName;
        }
        
        // 添加微信号
        if (wechatId) {
            persona.wechatId = wechatId;
        }
        
        // 添加头像 - 支持文件路径存储 (APK)
        if (this.currentAvatarPath) {
            // APK: 使用文件路径
            persona.avatarPath = this.currentAvatarPath;
            persona.avatar = null; // 清空 base64 数据
        } else if (this.currentAvatarData) {
            persona.avatar = this.currentAvatarData;
        }

        // 添加"我"的绑定头像（独立于面具，用于此卡的聊天场景，可作情侣头像）
        if (this.currentMyBoundAvatarPath) {
            persona.myBoundAvatarPath = this.currentMyBoundAvatarPath;
            persona.myBoundAvatar = null;
        } else if (this.currentMyBoundAvatarData) {
            persona.myBoundAvatar = this.currentMyBoundAvatarData;
        }

        // 添加个性签名
        if (signatureInput) {
            persona.signature = signatureInput;
        }
        
        // 添加地区和距离信息
        persona.region = region;
        persona.isRemote = isRemote;
        if (distance) {
            persona.distance = distance;
        }
        
        // 编辑已有人设时，保留原始ID（关系网数据以persona.id为外键）
        if (this.currentEditingIndex !== undefined && this.currentEditingIndex !== null && this.currentEditingIndex >= 0) {
            const existingPersona = this.customPersonas[this.currentEditingIndex];
            if (existingPersona && existingPersona.id) {
                persona.id = existingPersona.id;
            }
            // 保留 contactId（NPC转正卡的联系人绑定）
            if (existingPersona && existingPersona.contactId) {
                persona.contactId = existingPersona.contactId;
            }
        }
        persona.timestamp = Date.now();
        
        // 处理面具人设
        const maskEnabled = document.getElementById('mask-persona-toggle').checked;
        const maskModeToggle = document.getElementById('mask-mode-toggle');
        
        if (maskEnabled) {
            let maskPersona = {};
            
            if (maskModeToggle.checked) {
                // 面具详细模式
                maskPersona = {
                    name: document.getElementById('mask-detailed-name').value.trim(),
                    gender: document.getElementById('mask-detailed-gender').value.trim(),
                    age: document.getElementById('mask-detailed-age').value.trim(),
                    birthday: document.getElementById('mask-detailed-birthday').value.trim(),
                    identity: document.getElementById('mask-detailed-identity').value.trim(),
                    nickname: document.getElementById('mask-detailed-nickname').value.trim(),
                    personality: document.getElementById('mask-detailed-personality').value.trim(),
                    appearance: document.getElementById('mask-detailed-appearance').value.trim(),
                    relationship: document.getElementById('mask-detailed-relationship').value.trim(),
                    communication_style: document.getElementById('mask-detailed-communication').value.trim(),
                    lifestyle: document.getElementById('mask-detailed-lifestyle').value.trim(),
                    background: document.getElementById('mask-detailed-background').value.trim(),
                    nsfw_info: document.getElementById('mask-detailed-sexual').value.trim(),
                    mode: 'detailed'
                };
                
                if (!maskPersona.name) {
                    alert('请填写面具人设的姓名');
                    return;
                }
            } else {
                // 面具简单模式
                const maskName = document.getElementById('mask-simple-name').value.trim();
                const maskDescription = document.getElementById('mask-simple-description').value.trim();
                
                if (!maskName || !maskDescription) {
                    alert('请填写面具人设的姓名和描述');
                    return;
                }
                
                maskPersona = {
                    name: maskName,
                    bio: maskDescription,
                    mode: 'simple'
                };
            }

            persona.maskPersona = maskPersona;
            persona.useMask = true;
        } else {
            persona.useMask = false;
        }
        
        // 保存世界书关联 - 从现有数据中读取，保留通过弹窗保存的关联
        if (this.currentEditingIndex === -1) {
            // 编辑"我的"人设 - 从数据库读取现有的 linkedWorldbooks
            const existingPersona = await AppDB.appSettings.get('my_persona');
            persona.linkedWorldbooks = existingPersona?.value?.linkedWorldbooks || [];
        } else if (this.currentEditingIndex !== undefined && this.currentEditingIndex !== null) {
            // 编辑现有人设 - 从内存读取（可能已通过弹窗更新）
            const existingPersona = this.customPersonas[this.currentEditingIndex];
            persona.linkedWorldbooks = existingPersona?.linkedWorldbooks || [];
        } else if (this.isEditingAIPersona && this.currentEditingLikedIndex !== undefined) {
            // AI人设 - 从喜欢列表读取
            const likedPersona = this.likedPersonas[this.currentEditingLikedIndex];
            persona.linkedWorldbooks = likedPersona.savedPersona?.linkedWorldbooks || [];
        } else {
            // 新增人设 - 初始化为空数组
            persona.linkedWorldbooks = [];
        }
        
        // 判断是编辑还是新增
        if (this.currentEditingIndex === -1) {
            // 编辑"我的"人设
            await AppDB.appSettings.put({ key: 'my_persona', value: persona });
            
            // 更新微信"我的"页面显示
            const nicknameDisplay = document.getElementById('me-nickname-display');
            const wechatIdDisplay = document.getElementById('me-wechat-id-display');
            if (nicknameDisplay) {
                nicknameDisplay.textContent = persona.nickname || persona.name || '未设置昵称';
            }
            if (wechatIdDisplay) {
                wechatIdDisplay.textContent = `微信号: ${persona.wechatId || '未设置'}`;
            }
            
            this.currentEditingIndex = null;
        } else if (this.currentEditingIndex !== undefined && this.currentEditingIndex !== null) {
            // 编辑模式 - 更新现有人设
            this.customPersonas[this.currentEditingIndex] = persona;
            this.currentEditingIndex = null;
            
            // 同时更新微信联系人列表中的人设信息（不重复添加）
            let existingContact = null;
            if (persona.contactId) {
                existingContact = await AppDB.contacts.get(persona.contactId);
            }
            if (!existingContact && persona.id != null) {
                // 【改微信号二次保存失联修复】按稳定外键 persona.id 匹配
                // （联系人存有完整 persona 副本，含同一 id），不受微信号变更影响。
                const _allContacts = await AppDB.contacts.toArray();
                existingContact = _allContacts.find(
                    c => c.persona && c.persona.id === persona.id
                ) || null;
            }
            if (!existingContact && persona.wechatId) {
                existingContact = await AppDB.contacts
                    .where('wechatId').equals(persona.wechatId)
                    .first();
            }
            if (existingContact) {
                // 构建更新对象，支持文件路径
                const updateData = {
                    persona: persona,
                    name: persona.wechatName || persona.name,
                    avatar: persona.avatar || (persona.wechatName || persona.name)[0],
                    wechatId: persona.wechatId || existingContact.wechatId
                };
                // APK: 同步 avatarPath
                if (persona.avatarPath) {
                    updateData.avatarPath = persona.avatarPath;
                    updateData.avatar = null; // 清空 base64
                }
                await AppDB.contacts.update(existingContact.id, updateData);
                await this.renderWechatContacts();
                if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
            }
        } else if (this.isEditingAIPersona && this.currentEditingLikedIndex !== undefined) {
            // AI生成人设第一次保存 - 标记为已保存，锁定微信号
            const likedPersona = this.likedPersonas[this.currentEditingLikedIndex];
            
            if (!likedPersona.isSaved) {
                // 第一次保存 - 锁定微信号并标记为已保存
                likedPersona.isSaved = true;
                likedPersona.savedWechatId = persona.wechatId; // 锁定微信号
                likedPersona.savedPersona = persona; // 保存完整人设数据
                
                // 更新localStorage
                this.saveLikedPersonas();
                this.renderLikedPersonas();
                
                // 重置标记但不移除从喜欢列表
                this.isEditingAIPersona = false;
                this.currentEditingLikedIndex = undefined;
                
                // 恢复好友申请开关显示
                const friendRequestSwitch = document.querySelector('.friend-request-switch');
                if (friendRequestSwitch) {
                    friendRequestSwitch.style.display = '';
                }
                
                // 返回遇见页
                this.returnToMeet();
                
                alert(`人设 "${persona.name}" 已保存！\n微信号 ${persona.wechatId} 已锁定，您仍可以编辑其他信息。`);
                return; // 不执行后续逻辑
            } else {
                // 再次编辑 - 更新人设信息，但不改变微信号
                likedPersona.savedPersona = persona;
                
                this.saveLikedPersonas();
                this.renderLikedPersonas();
                
                // 同步更新微信联系人列表中的人设信息（头像、名称等）
                const existingContact = await AppDB.contacts
                    .where('wechatId').equals(persona.wechatId)
                    .first();
                if (existingContact) {
                    // 构建更新对象，支持文件路径
                    const updateData = {
                        persona: persona,
                        name: persona.wechatName || persona.name,
                        avatar: persona.avatar || (persona.wechatName || persona.name)[0]
                    };
                    // APK: 同步 avatarPath
                    if (persona.avatarPath) {
                        updateData.avatarPath = persona.avatarPath;
                        updateData.avatar = null;
                    }
                    await AppDB.contacts.update(existingContact.id, updateData);
                    await this.renderWechatContacts();
                    if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
                }
                
                this.isEditingAIPersona = false;
                this.currentEditingLikedIndex = undefined;
                
                // 恢复好友申请开关显示
                const friendRequestSwitch = document.querySelector('.friend-request-switch');
                if (friendRequestSwitch) {
                    friendRequestSwitch.style.display = '';
                }
                
                // 返回遇见页
                this.returnToMeet();
                
                alert(`人设 "${persona.name}" 已更新！`);
                return; // 不执行后续逻辑
            }
        } else {
            // 新增模式 - 添加新人设
            this.customPersonas.push(persona);
        }
        
        // 先保存到localStorage
        this.saveCustomPersonas();
        
        // 然后渲染到界面
        this.renderCustomPersonas();
        
        // 如果开启了好友申请功能，AI主动发送好友申请
        if (friendRequestEnabled && wechatId) {
            setTimeout(() => {
                this.sendAIFriendRequest(persona);
            }, 1000);
        }
        
        // 恢复好友申请开关显示
        const friendRequestSwitch = document.querySelector('.friend-request-switch');
        if (friendRequestSwitch) {
            friendRequestSwitch.style.display = '';
        }
        
        // 返回遇见页
        this.returnToMeet();
        
        alert(`人设 "${persona.name}" 已保存！`);
        } finally {
            this.isSavingPersona = false;
        }
    },
    
    // 删除自定义人设
    deleteCustomPersona() {
        // 调试日志已移除
        
        // 防止删除"我的"人设
        if (this.currentEditingIndex === -1) {
            alert('不能删除"我的"人设');
            return;
        }
        
        if (this.currentEditingIndex === undefined || this.currentEditingIndex === null) {
            console.error('currentEditingIndex无效');
            alert('错误：无法识别要删除的人设');
            return;
        }
        
        const persona = this.customPersonas[this.currentEditingIndex];
        
        if (!persona) {
            console.error('找不到人设，索引:', this.currentEditingIndex);
            alert('错误：找不到要删除的人设');
            return;
        }
        
        // 调试日志已移除
        
        // 显示删除确认弹窗
        const modal = document.getElementById('delete-persona-modal');
        const nameDisplay = document.getElementById('delete-persona-name');
        
        if (!modal || !nameDisplay) {
            console.error('找不到删除弹窗元素');
            alert('错误：弹窗元素未找到');
            return;
        }
        
        nameDisplay.textContent = `"${persona.name}"`;
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        // 调试日志已移除
        
        // 获取按钮元素
        const keepChatBtn = document.getElementById('delete-keep-chat');
        const deleteAllBtn = document.getElementById('delete-all');
        const cancelBtn = document.getElementById('delete-cancel');
        
        if (!keepChatBtn || !deleteAllBtn || !cancelBtn) {
            console.error('找不到删除选项按钮');
            alert('错误：删除选项按钮未找到');
            return;
        }
        
        // 移除旧的事件监听器（如果有）
        const oldKeepHandler = keepChatBtn._deleteHandler;
        const oldDeleteAllHandler = deleteAllBtn._deleteHandler;
        const oldCancelHandler = cancelBtn._deleteHandler;
        
        if (oldKeepHandler) keepChatBtn.removeEventListener('click', oldKeepHandler);
        if (oldDeleteAllHandler) deleteAllBtn.removeEventListener('click', oldDeleteAllHandler);
        if (oldCancelHandler) cancelBtn.removeEventListener('click', oldCancelHandler);
        
        // 保留聊天记录并删除
        const newKeepHandler = () => {
        // 调试日志已移除
            this.deletePersonaKeepChat(persona);
            modal.style.display = 'none';
            vibrate();
        };
        keepChatBtn.addEventListener('click', newKeepHandler);
        keepChatBtn._deleteHandler = newKeepHandler;
        
        // 完全删除
        const newDeleteAllHandler = () => {
        // 调试日志已移除
            this.deletePersonaCompletely(persona);
            modal.style.display = 'none';
            vibrate();
        };
        deleteAllBtn.addEventListener('click', newDeleteAllHandler);
        deleteAllBtn._deleteHandler = newDeleteAllHandler;
        
        // 取消
        const newCancelHandler = () => {
        // 调试日志已移除
            modal.style.display = 'none';
            vibrate();
        };
        cancelBtn.addEventListener('click', newCancelHandler);
        cancelBtn._deleteHandler = newCancelHandler;
    },
    
    // === 删除人设时的全量数据清理（共用方法） ===
    async _cleanupAllPersonaData(cId, persona, existingContact) {
        const pId = persona.id; // 人设卡ID（用于云栖家园，非contactId）
        const cIdStr = String(cId);
        try {
            // ===== 1. 微信核心数据 =====
            // 1a. 朋友圈
            await AppDB.appSettings.delete(`contact_moments_${cId}`);
            try {
                const contactName = existingContact.name;
                if (contactName) {
                    const allMoments = await AppDB.moments.toArray();
                    const toDelete = allMoments.filter(m => m.username === contactName);
                    if (toDelete.length > 0) {
                        await AppDB.moments.bulkDelete(toDelete.map(m => m.id));
                    }
                }
            } catch (e) { console.error('[删除清理] 朋友圈失败:', e); }
            // 1b. 联系人朋友圈表
            try { await AppDB.contactMoments.where('contactId').equals(cId).delete(); } catch(e) {}
            // 1c. 备注/字体/颜色/背景/聊天设置
            await AppDB.appSettings.delete(`contact_remark_${cId}`);
            await AppDB.appSettings.delete(`chat_font_size_${cId}`);
            await AppDB.appSettings.delete(`chat_font_color_${cId}`);
            await AppDB.appSettings.delete(`chat_bg_${cId}`);
            await AppDB.appSettings.delete(`chat_settings_${cId}`);
            // 1d. 置顶记录
            try {
                const pinnedToDelete = await AppDB.pinnedChats
                    .where('chatId').equals(cId)
                    .filter(r => r.isGroup === false)
                    .toArray();
                if (pinnedToDelete.length > 0) {
                    await AppDB.pinnedChats.bulkDelete(pinnedToDelete.map(r => r.id));
                }
            } catch (e) { console.error('[删除清理] 置顶失败:', e); }
            // 1e. 联系人配置/地址/标签
            try { await AppDB.contactSettings.delete(cId); } catch(e) {}
            try { await AppDB.contactAddresses.delete(cId); } catch(e) {}
            try { await AppDB.contactTags.delete(cId); } catch(e) {}
            // 1f. 线下见面状态
            try { await AppDB.offlineMeetingStates.delete(cId); } catch(e) {}
            // 1g. 语音缓存
            try { await AppDB.voiceCache.where('contactId').equals(cId).delete(); } catch(e) {}

            // ===== 2. 记忆App =====
            // 【类型兼容】memories.contactId 已统一为 String，需双删兼容历史 Number 脏数据
            try { await AppDB.memories.where('contactId').equals(cIdStr).delete(); } catch(e) {}
            try { await AppDB.memories.where('contactId').equals(cId).delete(); } catch(e) {}

            // ===== 3. 眠梦App =====
            try { await AppDB.dreamlandSessions.where('contactId').equals(cId).delete(); } catch(e) {}

            // ===== 4. 踪迹App（contactId存储为String） =====
            try { await AppDB.traces.where('contactId').equals(cIdStr).delete(); } catch(e) {}
            // 清理踪迹绑定
            try {
                const traceBound = await AppDB.appSettings.get('trace_bound_contact');
                if (traceBound && (traceBound.value == cId || traceBound.value == cIdStr)) {
                    await AppDB.appSettings.delete('trace_bound_contact');
                }
            } catch(e) {}

            // ===== 5. 日程App（contactId存储为String） =====
            try { await AppDB.aiSchedules.where('contactId').equals(cIdStr).delete(); } catch(e) {}

            // ===== 6. 监控App =====
            try {
                const monList = await AppDB.appSettings.get('monitoring_list');
                if (monList?.value && Array.isArray(monList.value)) {
                    monList.value = monList.value.filter(id => id != cId);
                    await AppDB.appSettings.put(monList);
                }
            } catch(e) {}
            try {
                const monByList = await AppDB.appSettings.get('monitored_by_list');
                if (monByList?.value && Array.isArray(monByList.value)) {
                    monByList.value = monByList.value.filter(id => id != cId);
                    await AppDB.appSettings.put(monByList);
                }
            } catch(e) {}

            // ===== 7. 查手机App（10表） =====
            try { await AppDB.phoneProfiles.delete(cId); } catch(e) {}
            try { await AppDB.phoneContacts.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneChatLogs.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneFinance.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneAlbum.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneSearchHistory.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneMemos.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneContent.where('ownerContactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneCheckLogs.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.phoneEvidence.where('ownerContactId').equals(cId).delete(); } catch(e) {}

            // ===== 8. 监视机器人App =====
            try { await AppDB.spyRobots.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.spyReports.where('contactId').equals(cId).delete(); } catch(e) {}

            // ===== 9. 衣帽间App（5表） =====
            try { await AppDB.wardrobeItems.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.wardrobeOutfits.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.wardrobeDaily.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.wardrobeTrash.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.wardrobeRoomLayout.delete(cId); } catch(e) {}

            // ===== 10. 桌宠系统（4表） =====
            try { await AppDB.petModels.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.petChats.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.petMemories.where('contactId').equals(cId).delete(); } catch(e) {}
            try { await AppDB.petPresetMessages.where('contactId').equals(cId).delete(); } catch(e) {}

            // ===== 11. 群聊成员 =====
            try {
                const allGroups = await AppDB.groupChats.toArray();
                for (const group of allGroups) {
                    if (group.memberIds && group.memberIds.includes(cId)) {
                        group.memberIds = group.memberIds.filter(id => id !== cId);
                        await AppDB.groupChats.put(group);
                    }
                }
            } catch(e) {}

            // ===== 12. 云栖家园（用persona.id，非contactId） =====
            if (pId) {
                try { await AppDB.gardenMessages.where('companionId').equals(pId).delete(); } catch(e) {}
                try { await AppDB.gardenSaves.delete(pId); } catch(e) {}
                try {
                    const gardenBinding = await AppDB.appSettings.get('garden_companion_binding');
                    if (gardenBinding?.value?.personaId === pId) {
                        await AppDB.appSettings.delete('garden_companion_binding');
                    }
                } catch(e) {}
            }

            // ===== 13. 好友申请 =====
            if (typeof FriendRequestManager !== 'undefined' && persona.wechatId) {
                const beforeLen = FriendRequestManager.requests.length;
                FriendRequestManager.requests = FriendRequestManager.requests.filter(r => {
                    return !(r.persona && (r.persona.wechatId === persona.wechatId || r.persona.id === pId));
                });
                if (FriendRequestManager.requests.length < beforeLen) {
                    await FriendRequestManager.saveRequests();
                    FriendRequestManager.updateBadge();
                }
            }

            console.log(`[删除清理] 人设 "${persona.name}" 的全部关联数据已清理完成`);
        } catch (err) {
            console.error('[删除清理] 全量清理出错:', err);
        }
    },

    // 删除人设但保留聊天记录
    async deletePersonaKeepChat(persona) {
        // 关系网级联处理（必须在splice之前，此时persona对象仍完整）
        if (typeof RelationshipManager !== 'undefined') {
            await RelationshipManager.onPersonaDeleted(persona);
        }
        // 从自定义人设列表中删除
        this.customPersonas.splice(this.currentEditingIndex, 1);
        this.saveCustomPersonas();
        this.renderCustomPersonas();
        
        // 从微信联系人列表中删除（但保留聊天记录）
        // 【残留/孤儿修复】不再只按 wechatId 取一条：联系人可能有重复记录，
        // 或二次保存改过微信号导致联系人 wechatId 与人设不一致。
        // 按稳定键集合 {persona.id ∪ persona.contactId ∪ wechatId} 全匹配并逐个标记。
        {
            const _allContacts = await AppDB.contacts.toArray();
            const _matched = _allContacts.filter(c =>
                (c.persona && persona.id != null && c.persona.id === persona.id) ||
                (persona.contactId != null && c.id === persona.contactId) ||
                (persona.wechatId && c.wechatId === persona.wechatId)
            );

            for (const _contact of _matched) {
                const cId = _contact.id;

                // 标记为已删除人设，保留聊天记录
                await AppDB.contacts.update(cId, {
                    personaDeleted: true,
                    deletedAt: Date.now()
                });

                // 全量清理该联系人的所有App关联数据（聊天记录保留）
                await this._cleanupAllPersonaData(cId, persona, _contact);
            }

            // 无条件刷新（即使没匹配到，也刷掉可能的脏 DOM）
            await this.renderWechatContacts();
            if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
        }
        
        this.currentEditingIndex = null;
        
        // 如果在网格视图中，更新视图
        const gridPage = document.getElementById('personas-grid');
        if (gridPage && gridPage.classList.contains('active')) {
            if (this.customPersonas.length === 0) {
                this.returnToMeet();
            } else {
                this.renderPersonasGrid();
            }
        } else {
            this.returnToMeet();
        }
        
        alert(`人设 "${persona.name}" 已删除！\n\n聊天记录已保留，但无法发送新消息。`);
    },
    
    // 完全删除人设、联系人和聊天记录
    async deletePersonaCompletely(persona) {
        // 关系网级联处理（必须在splice之前，此时persona对象仍完整）
        if (typeof RelationshipManager !== 'undefined') {
            await RelationshipManager.onPersonaDeleted(persona);
        }
        // 从自定义人设列表中删除
        this.customPersonas.splice(this.currentEditingIndex, 1);
        this.saveCustomPersonas();
        this.renderCustomPersonas();
        
        // 从微信联系人列表中完全删除
        // 【残留/孤儿修复】不再只按 wechatId 取一条：联系人可能有重复记录，
        // 或二次保存改过微信号导致联系人 wechatId 与人设不一致。
        // 按稳定键集合 {persona.id ∪ persona.contactId ∪ wechatId} 全匹配并全删。
        {
            const _allContacts = await AppDB.contacts.toArray();
            const _matched = _allContacts.filter(c =>
                (c.persona && persona.id != null && c.persona.id === persona.id) ||
                (persona.contactId != null && c.id === persona.contactId) ||
                (persona.wechatId && c.wechatId === persona.wechatId)
            );

            for (const _contact of _matched) {
                const cId = _contact.id;

                // 删除聊天记录（从 IndexedDB）
                if (typeof ChatDBHelper !== 'undefined') {
                    await ChatDBHelper.deleteMessages(cId);
                }

                // 全量清理该联系人的所有App关联数据
                await this._cleanupAllPersonaData(cId, persona, _contact);

                // 删除联系人记录本身
                await AppDB.contacts.delete(cId);
            }

            // 无条件刷新（即使没匹配到，也刷掉可能的脏 DOM）
            await this.renderWechatContacts();
            if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
        }
        
        this.currentEditingIndex = null;
        
        // 如果在网格视图中，更新视图
        const gridPage = document.getElementById('personas-grid');
        if (gridPage && gridPage.classList.contains('active')) {
            if (this.customPersonas.length === 0) {
                this.returnToMeet();
            } else {
                this.renderPersonasGrid();
            }
        } else {
            this.returnToMeet();
        }
        
        alert(`人设 "${persona.name}" 及所有相关数据已完全删除！`);
    },
    
    // 清空创建表单
    clearCreateForm() {
        // 简单模式
        document.getElementById('simple-name').value = '';
        document.getElementById('simple-description').value = '';
        
        // 详细模式
        document.getElementById('detailed-name').value = '';
        document.getElementById('detailed-gender').value = '';
        document.getElementById('detailed-age').value = '';
        document.getElementById('detailed-birthday').value = '';
        document.getElementById('detailed-identity').value = '';
        document.getElementById('detailed-nickname').value = '';
        document.getElementById('detailed-personality').value = '';
        document.getElementById('detailed-appearance').value = '';
        document.getElementById('detailed-relationship').value = '';
        document.getElementById('detailed-communication').value = '';
        document.getElementById('detailed-lifestyle').value = '';
        document.getElementById('detailed-background').value = '';
        document.getElementById('detailed-sexual').value = '';
        
        // 重置开关
        const modeToggle = document.getElementById('persona-mode-toggle');
        modeToggle.checked = false;
        document.getElementById('simple-mode').style.display = 'block';
        document.getElementById('detailed-mode').style.display = 'none';
        
        // 清空微信昵称、微信号和好友申请
        document.getElementById('persona-wechat-name').value = '';
        document.getElementById('persona-wechat-id').value = '';
        document.getElementById('friend-request-toggle').checked = false;
        
        // 清空个性签名
        document.getElementById('persona-signature').value = '';
        
        // 清空地区和距离
        document.getElementById('persona-region').value = '';
        document.getElementById('persona-distance').value = '';
        document.getElementById('persona-distance-section').style.display = 'none';
        
        // 清空头像
        this.clearPersonaAvatar();

        // 清空"我"的绑定头像
        this.clearMyBoundAvatar();

        // 清空面具人设
        document.getElementById('mask-persona-toggle').checked = false;
        document.getElementById('mask-mode-toggle').checked = false;
        document.getElementById('mask-mode-section').style.display = 'none';
        document.getElementById('mask-simple-mode').style.display = 'none';
        document.getElementById('mask-detailed-mode').style.display = 'none';

        // 清空面具简单模式
        document.getElementById('mask-simple-name').value = '';
        document.getElementById('mask-simple-description').value = '';
        
        // 清空面具详细模式
        document.getElementById('mask-detailed-name').value = '';
        document.getElementById('mask-detailed-gender').value = '';
        document.getElementById('mask-detailed-age').value = '';
        document.getElementById('mask-detailed-birthday').value = '';
        document.getElementById('mask-detailed-identity').value = '';
        document.getElementById('mask-detailed-nickname').value = '';
        document.getElementById('mask-detailed-personality').value = '';
        document.getElementById('mask-detailed-appearance').value = '';
        document.getElementById('mask-detailed-relationship').value = '';
        document.getElementById('mask-detailed-communication').value = '';
        document.getElementById('mask-detailed-lifestyle').value = '';
        document.getElementById('mask-detailed-background').value = '';
        document.getElementById('mask-detailed-sexual').value = '';
        
        // 重置编辑索引和删除按钮
        this.currentEditingIndex = null;
        const deleteBtn = document.getElementById('delete-persona-btn');
        if (deleteBtn) {
            deleteBtn.style.display = 'none';
        }
        // 隐藏关系网入口
        const relSection = document.getElementById('relationship-entry-section');
        if (relSection) relSection.style.display = 'none';
        // 隐藏面具关系网入口
        const maskRelSection = document.getElementById('mask-relationship-entry-section');
        if (maskRelSection) maskRelSection.style.display = 'none';
    },
    
    // 加载自定义人设
    async loadCustomPersonas() {
        const personas = await AppDB.personas.toArray();
        if (personas.length > 0) {
            this.customPersonas = personas;
            this.renderCustomPersonas();
        }
    },
    
    // 保存自定义人设到 IndexedDB
    async saveCustomPersonas() {
        // 清空并重新保存所有人设
        await AppDB.personas.clear();
        for (const persona of this.customPersonas) {
            // 确保每个 persona 都有 id（使用 timestamp 作为 id）
            if (!persona.id) {
                persona.id = persona.timestamp || Date.now();
            }
            await AppDB.personas.put(persona);
        }
    },
    
    // 渲染自定义人设列表（上方区域）- 层叠卡片样式
    renderCustomPersonas() {
        const list = document.getElementById('custom-personas-list');
        
        // 调试日志已移除
        // 调试日志已移除
        
        if (this.customPersonas.length === 0) {
            list.innerHTML = `
                <div class="saved-persona-placeholder">
                    <div class="placeholder-text">暂无自定义人设</div>
                    <div class="placeholder-hint">点击左侧+号创建</div>
                </div>
            `;
            return;
        }
        
        // 创建层叠卡片容器
        list.innerHTML = `
            <div class="stacked-cards-container" id="stacked-cards-container">
                ${this.customPersonas.map((persona, index) => `
                    <div class="saved-persona-card stacked" data-index="${index}" style="transform: translateY(${index * 8}px) scale(${1 - index * 0.05}); z-index: ${100 - index};">
                        <div class="saved-persona-avatar">${persona.name[0]}</div>
                        <div class="saved-persona-info">
                            <div class="saved-persona-name">${persona.name}</div>
                            <div class="saved-persona-desc">${persona.bio || '详细人设'}</div>
                        </div>
                    </div>
                `).join('')}
                <div class="card-count-badge">${this.customPersonas.length}</div>
            </div>
        `;
        
        // 绑定点击事件 - 打开网格浏览页面
        const container = document.getElementById('stacked-cards-container');
        if (container) {
            container.addEventListener('click', () => {
                this.openPersonasGridView();
                vibrate();
            });
        }
    },
    
    // 打开网格视图页面
    openPersonasGridView() {
        const meetPage = document.getElementById('meet');
        const gridPage = document.getElementById('personas-grid');
        
        if (meetPage && gridPage) {
            // meet页面滑动到左边
            meetPage.classList.remove('active');
            meetPage.classList.add('slide-out');
            
            // 网格页面从右边滑入
            gridPage.classList.add('slide-from-right');
            setTimeout(() => {
                gridPage.classList.remove('slide-from-right');
                gridPage.classList.add('slide-in', 'active');
            }, 10);
            
            this.renderPersonasGrid();
        }
        
        NavigationManager.push('personas-grid');
    },
    
    // 渲染网格布局
    renderPersonasGrid() {
        const gridContainer = document.querySelector('#personas-grid .personas-grid-container');
        if (!gridContainer) return;
        
        gridContainer.innerHTML = this.customPersonas.map((persona, index) => `
            <div class="persona-grid-card" data-index="${index}" 
                 onclick="MeetManager.editCustomPersona(${index})"
                 oncontextmenu="event.preventDefault(); MeetManager.deleteFromGrid(${index}); return false;">
                <div class="persona-grid-name">${persona.name}</div>
                <div class="persona-grid-wechat">${persona.wechatId || '未设置微信号'}</div>
            </div>
        `).join('');
    },
    
    // 从grid删除
    deleteFromGrid(index) {
        this.currentEditingIndex = index;
        this.deleteCustomPersona();
    },
    
    // 渲染当前人设卡片
    renderPersonaCard() {
        const viewer = document.getElementById('personas-viewer');
        if (!viewer || this.customPersonas.length === 0) return;
        
        const persona = this.customPersonas[this.currentViewingIndex];
        const cardContainer = viewer.querySelector('.persona-card-container');
        const counter = viewer.querySelector('.persona-counter');
        const prevBtn = viewer.querySelector('.persona-prev-btn');
        const nextBtn = viewer.querySelector('.persona-next-btn');
        
        // 更新计数器
        if (counter) {
            counter.textContent = `${this.currentViewingIndex + 1} / ${this.customPersonas.length}`;
        }
        
        // 更新按钮状态
        if (prevBtn) prevBtn.disabled = this.currentViewingIndex === 0;
        if (nextBtn) nextBtn.disabled = this.currentViewingIndex === this.customPersonas.length - 1;
        
        // 渲染卡片
        if (cardContainer) {
            cardContainer.innerHTML = `
                <div class="persona-card-fullscreen">
                    <div class="persona-card-header">
                        <div class="persona-avatar-large">${persona.name[0]}</div>
                        <div class="persona-name-large">${persona.name}</div>
                    </div>
                    <div class="persona-card-body">
                        ${persona.mode === 'detailed' ? `
                            <div class="persona-detail-item"><span class="label">性别：</span>${persona.gender || '未设置'}</div>
                            <div class="persona-detail-item"><span class="label">年龄：</span>${persona.age || '未设置'}</div>
                            <div class="persona-detail-item"><span class="label">身份：</span>${persona.identity || '未设置'}</div>
                            <div class="persona-detail-item"><span class="label">性格：</span>${persona.personality || '未设置'}</div>
                            <div class="persona-detail-item"><span class="label">外貌：</span>${persona.appearance || '未设置'}</div>
                            <div class="persona-detail-item"><span class="label">关系：</span>${persona.relationship || '未设置'}</div>
                        ` : `
                            <div class="persona-bio">${persona.bio || '暂无描述'}</div>
                        `}
                        ${persona.wechatId ? `<div class="persona-detail-item"><span class="label">微信号：</span>${persona.wechatId}</div>` : ''}
                        ${persona.useMask ? `<div class="persona-mask-tag">🎭 使用面具人设</div>` : ''}
                    </div>
                    <div class="persona-card-actions">
                        <button class="persona-edit-btn" onclick="MeetManager.editPersonaFromViewer(${this.currentViewingIndex})">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                            编辑
                        </button>
                        <button class="persona-delete-btn" onclick="MeetManager.deletePersonaFromViewer(${this.currentViewingIndex})">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="3 6 5 6 21 6"/>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                            </svg>
                            删除
                        </button>
                    </div>
                </div>
            `;
        }
    },
    
    // 编辑自定义人设
    async editCustomPersona(index) {
        const persona = this.customPersonas[index];
        this.currentEditingIndex = index;
        
        // 调试日志已移除
        
        // 确保导航历史中包含personas-grid（如果当前在网格页面）
        const gridPage = document.getElementById('personas-grid');
        if (gridPage && gridPage.classList.contains('active')) {
            // 不需要额外push，因为已经在personas-grid页面
            // openPersonaCreator会自动push create-persona
        }
        
        // 填充表单数据
        if (persona.mode === 'detailed') {
            // 切换到详细模式
            document.getElementById('persona-mode-toggle').checked = true;
            document.getElementById('simple-mode').style.display = 'none';
            document.getElementById('detailed-mode').style.display = 'block';
            
            // 填充详细模式数据
            document.getElementById('detailed-name').value = persona.name || '';
            document.getElementById('detailed-gender').value = persona.gender || '';
            document.getElementById('detailed-age').value = persona.age || '';
            document.getElementById('detailed-birthday').value = persona.birthday || '';
            document.getElementById('detailed-identity').value = persona.identity || '';
            document.getElementById('detailed-nickname').value = persona.nickname || '';
            document.getElementById('detailed-personality').value = persona.personality || '';
            document.getElementById('detailed-appearance').value = persona.appearance || '';
            document.getElementById('detailed-relationship').value = persona.relationship || '';
            document.getElementById('detailed-communication').value = persona.communication_style || '';
            document.getElementById('detailed-lifestyle').value = persona.lifestyle || '';
            document.getElementById('detailed-background').value = persona.background || '';
            document.getElementById('detailed-sexual').value = persona.nsfw_info || '';
        } else {
            // 简单模式
            document.getElementById('persona-mode-toggle').checked = false;
            document.getElementById('simple-mode').style.display = 'block';
            document.getElementById('detailed-mode').style.display = 'none';
            
            document.getElementById('simple-name').value = persona.name || '';
            document.getElementById('simple-description').value = persona.bio || '';
        }
        
        // 填充微信昵称、微信号和好友申请开关
        document.getElementById('persona-wechat-name').value = persona.wechatName || '';
        document.getElementById('persona-wechat-id').value = persona.wechatId || '';
        document.getElementById('friend-request-toggle').checked = false;
        
        // 填充头像
        if (persona.avatar) {
            this.setPersonaAvatar(persona.avatar);
        } else {
            this.clearPersonaAvatar();
        }

        // 填充"我"的绑定头像（独立于面具）
        if (persona.myBoundAvatar) {
            this.setMyBoundAvatar(persona.myBoundAvatar);
        } else {
            this.clearMyBoundAvatar();
        }

        // 填充个性签名
        document.getElementById('persona-signature').value = persona.signature || '';
        
        // 填充地区和距离
        const userCityRecord = await AppDB.appSettings.get('my_city');
        const userCity = userCityRecord?.value || '';
        const regionInput = document.getElementById('persona-region');
        const distanceSection = document.getElementById('persona-distance-section');
        const distanceInput = document.getElementById('persona-distance');
        
        if (persona.region && persona.region !== userCity) {
            regionInput.value = persona.region;
            distanceSection.style.display = 'block';
            distanceInput.value = persona.distance || '';
        } else {
            regionInput.value = '';
            distanceSection.style.display = 'none';
            distanceInput.value = '';
        }
        
        // 填充面具人设
        if (persona.useMask && persona.maskPersona) {
            const mask = persona.maskPersona;
            document.getElementById('mask-persona-toggle').checked = true;
            document.getElementById('mask-mode-section').style.display = 'flex';

            if (mask.mode === 'detailed') {
                document.getElementById('mask-mode-toggle').checked = true;
                document.getElementById('mask-simple-mode').style.display = 'none';
                document.getElementById('mask-detailed-mode').style.display = 'block';
                
                document.getElementById('mask-detailed-name').value = mask.name || '';
                document.getElementById('mask-detailed-gender').value = mask.gender || '';
                document.getElementById('mask-detailed-age').value = mask.age || '';
                document.getElementById('mask-detailed-birthday').value = mask.birthday || '';
                document.getElementById('mask-detailed-identity').value = mask.identity || '';
                document.getElementById('mask-detailed-nickname').value = mask.nickname || '';
                document.getElementById('mask-detailed-personality').value = mask.personality || '';
                document.getElementById('mask-detailed-appearance').value = mask.appearance || '';
                document.getElementById('mask-detailed-relationship').value = mask.relationship || '';
                document.getElementById('mask-detailed-communication').value = mask.communication_style || '';
                document.getElementById('mask-detailed-lifestyle').value = mask.lifestyle || '';
                document.getElementById('mask-detailed-background').value = mask.background || '';
                document.getElementById('mask-detailed-sexual').value = mask.nsfw_info || '';
            } else {
                document.getElementById('mask-mode-toggle').checked = false;
                document.getElementById('mask-simple-mode').style.display = 'block';
                document.getElementById('mask-detailed-mode').style.display = 'none';
                
                document.getElementById('mask-simple-name').value = mask.name || '';
                document.getElementById('mask-simple-description').value = mask.bio || '';
            }
        } else {
            document.getElementById('mask-persona-toggle').checked = false;
            document.getElementById('mask-mode-section').style.display = 'none';
            document.getElementById('mask-simple-mode').style.display = 'none';
            document.getElementById('mask-detailed-mode').style.display = 'none';
        }

        // 显示/隐藏面具关系网入口
        const maskRelSection = document.getElementById('mask-relationship-entry-section');
        if (maskRelSection) {
            if (persona.useMask && persona.maskPersona) {
                maskRelSection.style.display = '';
                this.loadMaskRelationshipCount(persona.id);
            } else {
                maskRelSection.style.display = 'none';
            }
        }
        
        // 打开创建页面
        this.openPersonaCreator();
        
        // 显示删除按钮（编辑模式）- 在openPersonaCreator之后设置
        setTimeout(() => {
            const deleteBtn = document.getElementById('delete-persona-btn');
            if (deleteBtn) {
                deleteBtn.style.cssText = 'display: block !important;'; // 强制显示
        // 调试日志已移除
            }
        }, 50);
        
        // 加载世界书列表（使用persona的ID，这里用index作为ID）
        WorldbookManager.loadPersonaWorldbooks(index);
        
        // 显示关系网入口并更新计数
        const relSection = document.getElementById('relationship-entry-section');
        if (relSection) {
            relSection.style.display = '';
            if (typeof RelationshipManager !== 'undefined') {
                RelationshipManager.getByOwner('persona', persona.id).then(rels => {
                    const desc = document.getElementById('relationship-entry-desc');
                    if (desc) {
                        desc.textContent = rels.length > 0
                            ? `已有 ${rels.length} 个关系`
                            : '为这个角色添加家人、朋友、同事等关系';
                    }
                });
            }
        }
    },
    
    // 开始与人设聊天（通过微信联系人列表）
    startChatWithPersona(persona) {
        // 设置ChatManager的当前人设
        ChatManager.currentPersona = persona;
        ChatManager.currentChat = persona.name;
        
        // 更新聊天标题
        const headerTitle = document.querySelector('#chat .header-title');
        if (headerTitle) {
            headerTitle.textContent = persona.name;
        }
        
        // 清空之前的聊天记录（可选）
        const chatMessages = document.getElementById('chat-messages');
        if (chatMessages) {
            chatMessages.innerHTML = '';
        }
    },
    
    // 加载喜欢的人设
    async loadLikedPersonas() {
        const likedPersonas = await AppDB.likedPersonas.toArray();
        if (likedPersonas.length > 0) {
            this.likedPersonas = likedPersonas;
            this.renderLikedPersonas();
        } else {
            // 确保初始化为空数组
            this.likedPersonas = [];
            this.renderLikedPersonas();
        }
    },
    
    // 保存喜欢的人设到 IndexedDB
    async saveLikedPersonas() {
        await AppDB.likedPersonas.clear();
        for (const persona of this.likedPersonas) {
            await AppDB.likedPersonas.put(persona);
        }
    },
    
    // 渲染喜欢的人设列表（中间区域）
    renderLikedPersonas() {
        const list = document.getElementById('liked-personas-list');
        
        if (this.likedPersonas.length === 0) {
            list.innerHTML = `
                <div class="liked-persona-placeholder">
                    <div class="placeholder-text">暂无喜欢的人设</div>
                    <div class="placeholder-hint">点击下方卡片♥收藏</div>
                </div>
            `;
            return;
        }
        
        list.innerHTML = this.likedPersonas.map((persona, index) => {
            const cardClass = persona.isSaved ? 'liked-persona-card saved' : 'liked-persona-card';
            const statusBadge = persona.isSaved ? '<span class="saved-badge">✓ 已保存</span>' : '';
            return `
                <div class="${cardClass}" data-index="${index}">
                    <div class="liked-persona-avatar">${persona.name[0]}</div>
                    <div class="liked-persona-info">
                        <div class="liked-persona-name">${persona.name}${statusBadge}</div>
                        <div class="liked-persona-age">${persona.age}岁 · ${persona.location}</div>
                    </div>
                </div>
            `;
        }).join('');
        
        // 绑定点击事件查看详情
        list.querySelectorAll('.liked-persona-card').forEach(card => {
            card.addEventListener('click', () => {
                const index = parseInt(card.dataset.index);
                this.showLikedPersonaDetail(index);
                vibrate();
            });
        });
    },
    
    // 显示自定义人设详情
    showCustomPersonaDetail(index) {
        const persona = this.customPersonas[index];
        alert(`自定义人设：${persona.name}\n\n${persona.bio}\n\n（自己编写的人设详情）`);
    },
    
    // 显示喜欢的人设详情 - 打开详细编辑页面
    async showLikedPersonaDetail(index) {
        const persona = this.likedPersonas[index];
        this.currentEditingLikedIndex = index;
        
        // 打开AI人设详情页面，并填充AI生成的数据
        const currentPage = document.querySelector('.page.active');
        const aiPersonaPage = document.getElementById('ai-persona-detail');
        
        if (aiPersonaPage && currentPage) {
            currentPage.classList.remove('active');
            currentPage.classList.add('slide-out');
            
            aiPersonaPage.classList.add('slide-from-right');
            setTimeout(() => {
                aiPersonaPage.classList.remove('slide-from-right');
                aiPersonaPage.classList.add('slide-in', 'active');
            }, 10);
        }
        
        NavigationManager.push('ai-persona-detail');
        
        // 设置页面标题
        const headerTitle = aiPersonaPage.querySelector('.header-title');
        if (headerTitle) {
            headerTitle.textContent = persona.isSaved ? 'AI人设详情' : 'AI生成人设详情';
        }
        
        const deleteBtn = document.getElementById('delete-ai-persona-btn');
        if (deleteBtn) {
            deleteBtn.style.display = 'none';
        }
        
        // 从数据填充详细人设信息
        if (persona.savedPersona) {
            // 已保存 - 直接使用保存的数据
            const saved = persona.savedPersona;
            document.getElementById('ai-detailed-name').value = saved.name || '';
            document.getElementById('ai-detailed-gender').value = saved.gender || '';
            document.getElementById('ai-detailed-age').value = saved.age || '';
            document.getElementById('ai-detailed-birthday').value = saved.birthday || '';
            document.getElementById('ai-detailed-identity').value = saved.identity || '';
            document.getElementById('ai-detailed-nickname').value = saved.nickname || '';
            document.getElementById('ai-detailed-personality').value = saved.personality || '';
            document.getElementById('ai-detailed-appearance').value = saved.appearance || '';
            document.getElementById('ai-detailed-relationship').value = saved.relationship || '';
            document.getElementById('ai-detailed-communication').value = saved.communication_style || '';
            document.getElementById('ai-detailed-lifestyle').value = saved.lifestyle || '';
            document.getElementById('ai-detailed-background').value = saved.background || '';
            document.getElementById('ai-detailed-sexual').value = saved.nsfw_info || '';
            
            // 填充微信信息
            document.getElementById('ai-persona-wechat-name').value = saved.name || '';
            document.getElementById('ai-persona-wechat-id').value = persona.savedWechatId || '';
            document.getElementById('ai-persona-signature').value = saved.signature || '';
            
            // 处理地区信息
            const userCityRecord = await AppDB.appSettings.get('my_city');
            const userCity = userCityRecord?.value || '';
            const regionInput = document.getElementById('ai-persona-region');
            const distanceSection = document.getElementById('ai-persona-distance-section');
            const distanceInput = document.getElementById('ai-persona-distance');
            
            if (saved.region && saved.region !== userCity) {
                regionInput.value = saved.region;
                distanceSection.style.display = 'block';
                distanceInput.value = saved.distance || '';
            } else {
                regionInput.value = '';
                distanceSection.style.display = 'none';
                distanceInput.value = '';
            }
        } else {
            // 未保存 - 从AI数据推断并填充
            const gender = this.inferGender(persona.name);
            const identity = this.extractIdentity(persona.bio, persona.detailedBio);
            
            document.getElementById('ai-detailed-name').value = persona.name || '';
            document.getElementById('ai-detailed-gender').value = gender || '';
            document.getElementById('ai-detailed-age').value = persona.age || '';
            document.getElementById('ai-detailed-birthday').value = this.inferBirthday(persona.age) || '';
            document.getElementById('ai-detailed-identity').value = identity || '';
            document.getElementById('ai-detailed-nickname').value = this.generateNickname(persona.name) || '';
            document.getElementById('ai-detailed-personality').value = this.generateDetailedPersonality(persona.personality, gender) || '';
            document.getElementById('ai-detailed-appearance').value = this.generateDetailedAppearance(persona, gender, identity) || '';
            document.getElementById('ai-detailed-relationship').value = '陌生人';
            document.getElementById('ai-detailed-communication').value = this.generateDetailedCommunication(persona.personality, gender) || '';
            document.getElementById('ai-detailed-lifestyle').value = this.generateDetailedLifestyle(persona.interests, identity) || '';
            document.getElementById('ai-detailed-background').value = this.generateDetailedBackground(persona, identity) || '';
            document.getElementById('ai-detailed-sexual').value = '';
            
            // 填充微信信息 - AI生成微信号
            const wechatId = this.generateWechatId(persona.name, persona.age);
            document.getElementById('ai-persona-wechat-name').value = persona.name || '';
            document.getElementById('ai-persona-wechat-id').value = wechatId;
            document.getElementById('ai-persona-signature').value = persona.bio || '';
            
            // 处理地区信息（遵守留空=同城，填写=异地的规则）
            const userCityRecord2 = await AppDB.appSettings.get('my_city');
            const userCity = userCityRecord2?.value || '';
            const regionInput = document.getElementById('ai-persona-region');
            const distanceSection = document.getElementById('ai-persona-distance-section');
            const distanceInput = document.getElementById('ai-persona-distance');
            
            if (persona.location && persona.location !== userCity) {
                // 异地 - 填写地区和生成距离描述
                regionInput.value = persona.location;
                distanceSection.style.display = 'block';
                distanceInput.value = this.generateDistanceDescription(userCity, persona.location);
            } else {
                // 同城 - 留空
                regionInput.value = '';
                distanceSection.style.display = 'none';
                distanceInput.value = '';
            }
        }
        
        // 设置所有输入框为只读模式
        this.setAIPersonaFormReadonly(true);
        
        // 如果已保存，微信号输入框永久锁定
        if (persona.isSaved) {
            const wechatIdInput = document.getElementById('ai-persona-wechat-id');
            if (wechatIdInput) {
                wechatIdInput.setAttribute('data-locked', 'true');
            }
        }
        
        // 显示编辑按钮
        this.showAIPersonaEditButton();
        
        // 隐藏好友申请开关
        const friendRequestSwitch = aiPersonaPage.querySelector('.friend-request-switch');
        if (friendRequestSwitch) {
            friendRequestSwitch.style.display = 'none';
        }
        
        // 加载世界书列表
        WorldbookManager.loadPersonaWorldbooks(null);
        
        // 设置标记
        this.isEditingAIPersona = true;
        this.isViewingAIPersona = true;
        
        vibrate();
    },
    
    // 辅助函数：生成微信号
    generateWechatId(name, age) {
        // 生成规则：拼音首字母 + 随机数字 + 年龄相关数字
        const pinyinMap = {
            '林': 'lin', '张': 'zhang', '苏': 'su', '王': 'wang', '陈': 'chen', '李': 'li', '周': 'zhou',
            '小': 'xiao', '雨': 'yu', '晨': 'chen', '阳': 'yang', '梦': 'meng', '瑶': 'yao',
            '浩': 'hao', '宇': 'yu', '诗': 'shi', '涵': 'han', '明': 'ming', '轩': 'xuan', '桐': 'tong'
        };
        
        let prefix = '';
        for (let char of name) {
            if (pinyinMap[char]) {
                prefix += pinyinMap[char];
            }
        }
        
        if (!prefix) prefix = 'wx';
        
        const randomNum = Math.floor(Math.random() * 999) + 100;
        const ageNum = age ? parseInt(age) : 20;
        const yearSuffix = (new Date().getFullYear() - ageNum) % 100;
        
        return `${prefix}${randomNum}_${yearSuffix}`;
    },
    
    // 辅助函数：生成距离描述
    generateDistanceDescription(fromCity, toCity) {
        const cityDistances = {
            '杭州': { '北京': 1200, '上海': 180, '广州': 1400, '深圳': 1450, '成都': 1900, '南京': 270 },
            '成都': { '北京': 1800, '上海': 1900, '广州': 1700, '深圳': 1800, '杭州': 1900, '南京': 1700 },
            '北京': { '杭州': 1200, '上海': 1200, '广州': 2100, '深圳': 2200, '成都': 1800, '南京': 900 },
            '上海': { '杭州': 180, '北京': 1200, '广州': 1400, '深圳': 1450, '成都': 1900, '南京': 300 },
            '深圳': { '北京': 2200, '上海': 1450, '杭州': 1450, '成都': 1800, '广州': 140, '南京': 1500 },
            '广州': { '北京': 2100, '上海': 1400, '杭州': 1400, '成都': 1700, '深圳': 140, '南京': 1450 },
            '南京': { '北京': 900, '上海': 300, '杭州': 270, '广州': 1450, '深圳': 1500, '成都': 1700 }
        };
        
        const directions = ['东北', '东南', '西北', '西南', '正东', '正西', '正南', '正北'];
        const direction = directions[Math.floor(Math.random() * directions.length)];
        
        let distance = 500;
        if (cityDistances[fromCity] && cityDistances[fromCity][toCity]) {
            distance = cityDistances[fromCity][toCity];
        }
        
        const provinces = Math.floor(distance / 500);
        
        return `距离约${distance}公里，在${fromCity}的${direction}方向${provinces > 0 ? `，中间隔了${provinces}个省` : ''}`;
    },
    
    // 辅助函数：生成详细的性格描述
    generateDetailedPersonality(basePersonality, gender) {
        if (!basePersonality) return '性格开朗随和，待人真诚友善';
        
        const extensions = {
            '温柔': gender === '女' ? 
                '温柔体贴，善解人意，说话轻声细语，总是能照顾到别人的感受。有时候会因为太为别人着想而忽略自己，但内心其实也渴望被关心和理解。' :
                '温柔体贴，成熟稳重，说话温和有分寸，懂得照顾别人的情绪。虽然外表温和，但在关键时刻也会展现出坚定的一面。',
            '开朗': gender === '女' ?
                '开朗活泼，充满活力，像小太阳一样能给周围的人带来快乐。喜欢结交新朋友，对生活充满热情，偶尔也会有小情绪但很快就能自我调节。' :
                '开朗乐观，阳光热情，总是充满正能量。喜欢和朋友打成一片，遇到困难也能保持积极的态度，是朋友圈里的开心果。',
            '活泼': '性格活泼外向，精力充沛，喜欢尝试新鲜事物。说话快人快语，有时候会显得有点毛躁，但真诚热情，很容易和人打成一片。',
            '文静': '性格文静内敛，不喜欢太过喧闹的环境，更喜欢安静地做自己喜欢的事。话虽然不多，但每句话都经过思考，和熟悉的人在一起会放松很多。',
            '幽默': '幽默风趣，总能用玩笑话活跃气氛，但懂得分寸，不会让人感到尴尬。乐观看待生活，即使遇到困难也能用幽默化解，是朋友聚会的调节器。',
            '独立': '独立自主，有自己的想法和主见，不喜欢依赖别人。做事有条理，目标明确，虽然独立但也不排斥与人合作，只是更习惯靠自己。'
        };
        
        for (let key in extensions) {
            if (basePersonality.includes(key)) {
                return extensions[key];
            }
        }
        
        return basePersonality + '。为人真诚，待人友善，懂得换位思考，是值得深交的朋友。';
    },
    
    // 辅助函数：生成详细的外观描述
    generateDetailedAppearance(persona, gender, identity) {
        const age = persona.age || 25;
        let appearance = '';
        
        // 基础描述
        if (age < 23) {
            appearance = gender === '女' ? 
                '年轻清新的面容，皮肤白皙细腻，笑起来有浅浅的梨涡。' :
                '年轻帅气，五官清秀，皮肤还带着少年感的白净。';
        } else if (age < 27) {
            appearance = gender === '女' ?
                '气质优雅，五官精致，皮肤保养得很好，散发着成熟女性的魅力。' :
                '成熟帅气，棱角分明的脸型，看起来很有男人味。';
        } else {
            appearance = gender === '女' ?
                '知性优雅的气质，五官端正，举手投足间透着成熟女性的从容。' :
                '成熟稳重的气场，面容沉稳，眼神中透着阅历和自信。';
        }
        
        // 身材描述
        if (identity && identity.includes('健身')) {
            appearance += gender === '女' ?
                '身材匀称紧致，长期健身带来的好身材一览无余。' :
                '身材健壮有型，肌肉线条明显，一看就是长期健身的成果。';
        } else if (identity && (identity.includes('舞蹈') || identity.includes('老师'))) {
            appearance += '身材修长优美，体态轻盈，一举一动都很有韵律感。';
        } else {
            appearance += gender === '女' ?
                '身材适中，比例匀称，看起来很舒服。' :
                '身材适中，体型标准，整体感觉很舒服。';
        }
        
        // 穿着风格
        const styles = {
            '插画师': '穿着偏文艺清新，喜欢简约舒适的棉麻质地，色彩搭配很有个人品味，常戴一副细框眼镜。',
            '设计师': '穿着很有设计感，善于用配饰点缀，整体造型简约但不简单，总能发现一些小心思。',
            '教练': '日常喜欢运动休闲风，紧身运动衣展现好身材，但也会有时尚的一面，私下穿搭很有品味。',
            '老师': '穿着得体大方，通常是简约知性的风格，给人很舒服的感觉，偶尔也会有小女生的可爱打扮。',
            '程序员': '穿着简约实用，喜欢T恤牛仔或卫衣，虽然不太讲究，但也不会邋遢，有自己的舒适区。',
            '学生': '穿着青春活力，喜欢流行元素，会尝试各种风格，时而清新时而酷帅，很有年轻人的朝气。'
        };
        
        let styleDesc = '穿着简约大方，有自己的风格，既不过分张扬也不会太过低调。';
        for (let key in styles) {
            if (identity && identity.includes(key)) {
                styleDesc = styles[key];
                break;
            }
        }
        
        appearance += styleDesc;
        
        return appearance;
    },
    
    // 辅助函数：生成详细的沟通风格
    generateDetailedCommunication(personality, gender) {
        if (!personality) return '说话自然随和，表达清晰，善于倾听，能让人感到舒适。';
        
        const styles = {
            '开朗': '说话语速适中，声音明朗，喜欢用"哈哈"、"嘿嘿"等语气词，常用表情包活跃气氛。聊天时很有感染力，能把快乐传递给对方。',
            '活泼': '说话快言快语，经常用"呀"、"啦"、"哦"等可爱的语气词，表情包使用频率很高。喜欢分享生活中的小事，聊天节奏轻快愉悦。',
            '温柔': '说话轻声细语，语气温和，常用"嗯嗯"、"好的呀"等柔和的表达。善于倾听，回复总是很贴心，让人感到被理解和关心。',
            '文静': '话不多但句句真诚，回复经过思考，不会随便敷衍。喜欢用完整的句子表达，较少用语气词，但能感受到真诚。',
            '幽默': '说话风趣幽默，常用反转和自嘲来制造笑点，但不会让人尴尬。喜欢用梗和段子，聊天氛围轻松愉快，能快速拉近距离。',
            '直爽': '说话直接坦率，不喜欢拐弯抹角，有什么说什么。可能有时候太直接会得罪人，但绝对不会背后说人，是个值得信赖的朋友。'
        };
        
        for (let key in styles) {
            if (personality.includes(key)) {
                return styles[key];
            }
        }
        
        return '说话自然真诚，既不过分客套也不会太随意，让人感到舒适。喜欢用恰当的表情包，聊天氛围轻松愉快。';
    },
    
    // 辅助函数：生成详细的生活习惯
    generateDetailedLifestyle(interests, identity) {
        let lifestyle = '';
        
        // 基础作息
        const schedules = [
            '早上7点左右起床，喜欢晨跑或做瑜伽开始新的一天。',
            '通常8点起床，不算早起也不赖床，作息比较规律。',
            '不太喜欢早起，通常睡到自然醒，周末可能会睡到中午。',
            '是个早起的人，喜欢早晨的安静时光，会看书或准备早餐。'
        ];
        lifestyle += schedules[Math.floor(Math.random() * schedules.length)];
        
        // 兴趣相关
        if (interests) {
            lifestyle += `平时喜欢${interests}，这些爱好占据了大部分业余时间。`;
        }
        
        // 饮食习惯
        const foodHabits = [
            '饮食比较健康，喜欢自己做饭，偶尔也会点外卖改善伙食。',
            '是个吃货，喜欢探索各种美食，周末常和朋友去尝试新餐厅。',
            '饮食比较随意，工作忙的时候会凑合，但也会注意营养均衡。',
            '很注重饮食健康，基本不吃垃圾食品，喜欢清淡的口味。'
        ];
        lifestyle += foodHabits[Math.floor(Math.random() * foodHabits.length)];
        
        // 社交习惯
        const socialHabits = [
            '周末喜欢和朋友出去玩，逛街、看电影、吃饭，享受社交的快乐。',
            '更喜欢安静的独处时光，周末常宅在家里做自己喜欢的事。',
            '社交和独处各占一半，既享受和朋友在一起的热闹，也珍惜独处的时光。',
            '是社交达人，朋友圈很广，经常有各种聚会和活动。'
        ];
        lifestyle += socialHabits[Math.floor(Math.random() * socialHabits.length)];
        
        // 睡眠习惯
        const sleepHabits = [
            '晚上11点左右睡觉，睡眠比较规律，很少熬夜。',
            '有点夜猫子倾向，经常会玩手机到凌晨，早上起来有点困难。',
            '睡眠质量很好，沾枕头就着，早上醒来精神饱满。',
            '睡眠比较浅，有时会失眠，所以很注重睡前的放松。'
        ];
        lifestyle += sleepHabits[Math.floor(Math.random() * sleepHabits.length)];
        
        return lifestyle;
    },
    
    // 辅助函数：生成详细的成长经历
    generateDetailedBackground(persona, identity) {
        const age = persona.age || 25;
        const location = persona.location || '某城市';
        const detailedBio = persona.detailedBio || '';
        
        let background = '';
        
        // 出生地和成长环境
        const birthplaces = [
            `出生在${location}的一个普通家庭，父母都是上班族，从小在温馨的环境中长大。`,
            `在${location}土生土长，家里还算宽裕，父母给了很多自由成长的空间。`,
            `小时候在老家长大，后来才来到${location}，经历过一段适应期但很快融入了这座城市。`,
            `${location}本地人，从小在这里长大，对这座城市的大街小巷都很熟悉。`
        ];
        background += birthplaces[Math.floor(Math.random() * birthplaces.length)];
        
        // 教育经历
        if (age < 23) {
            background += '刚从大学毕业不久，还带着校园的青涩和对未来的憧憬。大学期间参加过不少社团活动，结交了一群志同道合的朋友。';
        } else if (age < 28) {
            background += '大学毕业已经几年，工作之余会怀念大学时光的自由自在。大学时选择了自己喜欢的专业，为现在的职业打下了基础。';
        } else {
            background += '已经工作好几年了，积累了不少经验和阅历。大学毕业后一路走来，有过迷茫也有过坚定，逐渐找到了自己的节奏。';
        }
        
        // 职业经历（从identity推断）
        if (identity) {
            if (identity.includes('插画师') || identity.includes('设计师')) {
                background += '从小就对绘画感兴趣，大学选择了相关专业。毕业后一开始在公司工作，后来觉得不够自由，就选择了自由职业。虽然收入不太稳定，但能做自己喜欢的事很满足。';
            } else if (identity.includes('教练') || identity.includes('老师')) {
                background += '一直对这个职业充满热情，喜欢和人交流，帮助别人成长也让自己很有成就感。虽然有时候会累，但看到学员/学生的进步就觉得一切都值得。';
            } else if (identity.includes('程序员') || identity.includes('工程师')) {
                background += '大学学的就是理工科，毕业后顺理成章进入了互联网行业。工作节奏很快，经常加班，但也在不断学习新技术，感觉自己在持续成长。';
            } else {
                background += `从事${identity}工作已有一段时间，在这个过程中不断学习和成长，对这份职业有了更深的理解和热爱。`;
            }
        }
        
        // 性格形成
        background += detailedBio ? `\n\n${detailedBio}` : '经历过一些事，性格也在慢慢成熟。现在更懂得珍惜当下，也更清楚自己想要什么样的生活。';
        
        return background;
    },
    
    // 辅助函数：从名字推断性别
    inferGender(name) {
        const femaleChars = ['雨', '梦', '瑶', '涵', '诗', '晴', '雪', '婷', '娜', '莉', '小', '思', '欣', '慧', '静', '菲', '媛', '琳'];
        const maleChars = ['阳', '浩', '轩', '宇', '杰', '伟', '强', '磊', '鹏', '涛', '明', '刚', '毅', '锋', '辉', '俊'];
        
        for (let char of femaleChars) {
            if (name.includes(char)) return '女';
        }
        for (let char of maleChars) {
            if (name.includes(char)) return '男';
        }
        return '';
    },
    
    // 辅助函数：根据年龄推断生日
    inferBirthday(age) {
        if (!age) return '';
        const currentYear = new Date().getFullYear();
        const birthYear = currentYear - parseInt(age);
        const month = Math.floor(Math.random() * 12) + 1;
        const day = Math.floor(Math.random() * 28) + 1;
        return `${birthYear}年${month}月${day}日`;
    },
    
    // 辅助函数：从简介中提取身份
    extractIdentity(bio, detailedBio) {
        const text = (detailedBio || bio || '');
        const identityPatterns = [
            /是.*?(插画师|设计师|教练|老师|程序员|工程师|医生|律师|学生|职员|经理)/,
            /(插画师|设计师|教练|老师|程序员|工程师|医生|律师|学生|职员|经理)/
        ];
        
        for (let pattern of identityPatterns) {
            const match = text.match(pattern);
            if (match) return match[1] || match[0];
        }
        return '';
    },
    
    // 辅助函数：生成昵称
    generateNickname(name) {
        if (!name || name.length === 0) return '';
        if (name.length === 2) return `小${name[1]}`;
        if (name.length >= 3) return name.substring(1);
        return name;
    },
    
    // 辅助函数：生成外观描述
    generateAppearance(persona) {
        const age = persona.age || 25;
        const gender = this.inferGender(persona.name);
        
        let appearance = '';
        if (age < 25) {
            appearance = gender === '女' ? '年轻清新，穿着时尚有活力' : '年轻帅气，阳光有朝气';
        } else if (age < 30) {
            appearance = gender === '女' ? '气质优雅，穿着得体有品味' : '成熟稳重，穿着简约大方';
        } else {
            appearance = gender === '女' ? '知性优雅，举止得体' : '成熟内敛，气质沉稳';
        }
        
        return appearance;
    },
    
    // 辅助函数：推断沟通风格
    inferCommunicationStyle(personality) {
        if (!personality) return '自然随和，表达真诚';
        
        if (personality.includes('开朗') || personality.includes('活泼')) {
            return '说话活泼，喜欢用表情和语气词，充满热情';
        } else if (personality.includes('温柔') || personality.includes('体贴')) {
            return '语气温和，用词贴心，善于倾听';
        } else if (personality.includes('文静') || personality.includes('内向')) {
            return '话不多但真诚，表达简洁有深度';
        } else if (personality.includes('幽默') || personality.includes('风趣')) {
            return '说话幽默风趣，喜欢开玩笑活跃气氛';
        }
        
        return '表达自然真诚，沟通顺畅';
    },
    
    // 设置表单只读/可编辑状态
    setPersonaFormReadonly(readonly) {
        const formInputs = [
            'detailed-name', 'detailed-gender', 'detailed-age', 'detailed-birthday',
            'detailed-identity', 'detailed-nickname', 'detailed-personality',
            'detailed-appearance', 'detailed-relationship', 'detailed-communication',
            'detailed-lifestyle', 'detailed-background', 'detailed-sexual',
            'persona-wechat-name', 'persona-wechat-id', 'persona-region', 'persona-signature'
        ];
        
        formInputs.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                if (readonly) {
                    element.setAttribute('readonly', 'readonly');
                    element.style.backgroundColor = '#f5f5f5';
                    element.style.cursor = 'default';
                } else {
                    element.removeAttribute('readonly');
                    element.style.backgroundColor = '';
                    element.style.cursor = '';
                }
            }
        });
        
        // 模式切换开关也禁用
        const modeToggle = document.getElementById('persona-mode-toggle');
        if (modeToggle) {
            modeToggle.disabled = readonly;
        }
    },
    
    // 显示编辑按钮
    showEditButton() {
        let editBtn = document.getElementById('ai-persona-edit-btn');
        
        if (!editBtn) {
            // 创建编辑按钮
            editBtn = document.createElement('button');
            editBtn.id = 'ai-persona-edit-btn';
            editBtn.className = 'ai-edit-btn';
            editBtn.textContent = '编辑';
            editBtn.onclick = () => {
                this.enablePersonaEdit();
                vibrate();
            };
            
            // 插入到页面头部
            const pageHeader = document.querySelector('#create-persona .page-header');
            if (pageHeader) {
                pageHeader.appendChild(editBtn);
            }
        }
        
        editBtn.style.display = 'block';
    },
    
    // 启用编辑模式
    enablePersonaEdit() {
        this.setPersonaFormReadonly(false);
        
        // 如果微信号已锁定，保持只读状态
        const wechatIdInput = document.getElementById('persona-wechat-id');
        if (wechatIdInput && wechatIdInput.getAttribute('data-locked') === 'true') {
            wechatIdInput.setAttribute('readonly', 'readonly');
            wechatIdInput.style.backgroundColor = '#f5f5f5';
            wechatIdInput.style.cursor = 'default';
        }
        
        this.isViewingAIPersona = false;
        
        // 隐藏编辑按钮
        const editBtn = document.getElementById('ai-persona-edit-btn');
        if (editBtn) {
            editBtn.style.display = 'none';
        }
        
        // 更新标题
        const headerTitle = document.querySelector('#create-persona .header-title');
        if (headerTitle) {
            headerTitle.textContent = '编辑AI人设';
        }
    },
    
    // ===== AI人设专用函数 =====
    setAIPersonaFormReadonly(readonly) {
        const formInputs = [
            'ai-detailed-name', 'ai-detailed-gender', 'ai-detailed-age', 'ai-detailed-birthday',
            'ai-detailed-identity', 'ai-detailed-nickname', 'ai-detailed-personality',
            'ai-detailed-appearance', 'ai-detailed-relationship', 'ai-detailed-communication',
            'ai-detailed-lifestyle', 'ai-detailed-background', 'ai-detailed-sexual',
            'ai-persona-wechat-name', 'ai-persona-wechat-id', 'ai-persona-region', 'ai-persona-signature'
        ];
        
        formInputs.forEach(id => {
            const element = document.getElementById(id);
            if (element) {
                if (readonly) {
                    element.setAttribute('readonly', 'readonly');
                    element.style.backgroundColor = '#f5f5f5';
                    element.style.cursor = 'default';
                } else {
                    element.removeAttribute('readonly');
                    element.style.backgroundColor = '';
                    element.style.cursor = '';
                }
            }
        });
    },
    
    // 显示AI人设编辑按钮
    showAIPersonaEditButton() {
        let editBtn = document.getElementById('ai-persona-edit-btn');
        
        if (!editBtn) {
            // 创建编辑按钮
            editBtn = document.createElement('button');
            editBtn.id = 'ai-persona-edit-btn';
            editBtn.className = 'ai-edit-btn';
            editBtn.textContent = '编辑';
            editBtn.onclick = () => {
                this.enableAIPersonaEdit();
                vibrate();
            };
            
            // 插入到页面头部
            const pageHeader = document.querySelector('#ai-persona-detail .page-header');
            if (pageHeader) {
                pageHeader.appendChild(editBtn);
            }
        }
        
        editBtn.style.display = 'block';
    },
    
    // 启用AI人设编辑模式
    enableAIPersonaEdit() {
        this.setAIPersonaFormReadonly(false);
        
        // 如果微信号已锁定，保持只读状态
        const wechatIdInput = document.getElementById('ai-persona-wechat-id');
        if (wechatIdInput && wechatIdInput.getAttribute('data-locked') === 'true') {
            wechatIdInput.setAttribute('readonly', 'readonly');
            wechatIdInput.style.backgroundColor = '#f5f5f5';
            wechatIdInput.style.cursor = 'default';
        }
        
        this.isViewingAIPersona = false;
        
        // 隐藏编辑按钮
        const editBtn = document.getElementById('ai-persona-edit-btn');
        if (editBtn) {
            editBtn.style.display = 'none';
        }
        
        // 更新标题
        const headerTitle = document.querySelector('#ai-persona-detail .header-title');
        if (headerTitle) {
            headerTitle.textContent = '编辑AI人设';
        }
    },
    
    // ===== 微信号搜索和好友申请功能 =====
    
    // 初始化搜索功能
    initSearchFeature() {
        // 绑定搜索按钮
        document.getElementById('search-wechat-btn').addEventListener('click', () => {
            this.searchWechatId();
            vibrate();
        });
        
        // 点击搜索弹窗空白处关闭
        const searchModal = document.getElementById('search-wechat-modal');
        const searchModalDialog = searchModal.querySelector('.modal-dialog');
        searchModal.addEventListener('click', (e) => {
            // 点击弹窗外部或弹窗本身（不是内部内容）时关闭
            if (e.target === searchModal || (!searchModalDialog.contains(e.target) && e.target !== searchModalDialog)) {
                searchModal.style.display = 'none';
                vibrate();
            }
        });
        
        // 关闭添加好友弹窗
        document.getElementById('close-add-friend').addEventListener('click', () => {
            document.getElementById('add-friend-modal').style.display = 'none';
            vibrate();
        });
        
        // 取消添加好友
        document.getElementById('cancel-add-friend').addEventListener('click', () => {
            document.getElementById('add-friend-modal').style.display = 'none';
            vibrate();
        });
        
        // 发送好友申请
        document.getElementById('send-friend-request').addEventListener('click', () => {
            this.sendFriendRequest();
            vibrate();
        });
        
        // 关闭收到好友申请弹窗
        document.getElementById('close-friend-request-received').addEventListener('click', () => {
            document.getElementById('friend-request-received-modal').style.display = 'none';
            vibrate();
        });
        
        // 开始聊天
        document.getElementById('start-chat-with-friend').addEventListener('click', async () => {
            document.getElementById('friend-added-modal').style.display = 'none';
            
            // 关闭遇见页面
            const meetPage = document.getElementById('meet');
            meetPage.classList.remove('active');
            meetPage.style.opacity = '';
            meetPage.style.visibility = '';
            meetPage.style.transform = '';
            meetPage.style.pointerEvents = '';
            meetPage.style.zIndex = '';
            
            // 查找刚添加的联系人
            const contacts = await AppDB.contacts.toArray();
            if (contacts.length > 0 && this.currentFriend) {
                const contact = contacts.find(c => c.wechatId === this.currentFriend.wechatId);
                if (contact) {
                    // 直接打开该联系人的聊天框
                    this.openContactChat(contact.id);
                    vibrate();
                    return;
                }
            }
            
            vibrate();
        });
    },
    
    // 搜索微信号
    async searchWechatId() {
        const searchInput = document.getElementById('search-wechat-input');
        const wechatId = searchInput.value.trim();
        const resultDiv = document.getElementById('search-wechat-result');
        
        if (!wechatId) {
            alert('请输入微信号');
            return;
        }
        
        // 查找匹配的人设
        const matchedPersona = this.customPersonas.find(p => p.wechatId === wechatId);
        
        if (matchedPersona) {
            resultDiv.style.display = 'block';
            const displayName = matchedPersona.wechatName || matchedPersona.name;
            
            // 获取头像URL
            let avatarUrl = matchedPersona.avatar;
            
            const avatarHtml = avatarUrl && avatarUrl.startsWith('data:image')
                ? `<img src="${avatarUrl}" alt="${displayName}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;">`
                : `<span style="color: white; font-size: 18px; font-weight: 500;">${avatarUrl || displayName[0]}</span>`;
            resultDiv.innerHTML = `
                <div class="search-result-item" data-wechat-id="${wechatId}">
                    <div class="search-result-avatar">${avatarHtml}</div>
                    <div class="search-result-info">
                        <div class="search-result-name">${displayName}</div>
                        <div class="search-result-wechat-id">微信号：${wechatId}</div>
                    </div>
                </div>
            `;
            
            // 点击结果打开添加好友页面
            resultDiv.querySelector('.search-result-item').addEventListener('click', () => {
                this.showAddFriendModal(matchedPersona);
                vibrate();
            });
        } else {
            resultDiv.style.display = 'block';
            resultDiv.innerHTML = `
                <div style="text-align: center; padding: 30px; color: #999;">
                    <p>未找到该用户</p>
                    <p style="font-size: 13px; margin-top: 8px;">请确认微信号是否正确</p>
                </div>
            `;
        }
    },
    
    // 显示添加好友弹窗
    async showAddFriendModal(persona) {
        document.getElementById('search-wechat-modal').style.display = 'none';
        document.getElementById('add-friend-modal').style.display = 'flex';
        
        // 显示好友信息
        const previewDiv = document.getElementById('friend-info-preview');
        const displayName = persona.wechatName || persona.name;
        
        // 获取头像URL
        let avatarUrl = persona.avatar;
        
        const avatarHtml = avatarUrl && avatarUrl.startsWith('data:image')
            ? `<img src="${avatarUrl}" alt="${displayName}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 8px;">`
            : `<span style="color: white; font-size: 24px; font-weight: 500;">${avatarUrl || displayName[0]}</span>`;
        previewDiv.innerHTML = `
            <div class="friend-preview-avatar">${avatarHtml}</div>
            <div class="friend-preview-name">${displayName}</div>
        `;
        
        // 设置默认申请词
        document.getElementById('friend-request-message').value = '我是...';
        
        // 保存当前要添加的人设
        this.currentAddingPersona = persona;
    },
    
    // 发送好友申请（用户主动添加）
    sendFriendRequest() {
        const message = document.getElementById('friend-request-message').value.trim();
        
        if (!message) {
            alert('请输入验证信息');
            return;
        }
        
        // 关闭弹窗
        document.getElementById('add-friend-modal').style.display = 'none';
        
        // 添加到微信联系人列表
        this.addToWechatContacts(this.currentAddingPersona);
        
        // 模拟发送申请后，AI自动通过
        setTimeout(() => {
            this.showFriendAddedSuccess(this.currentAddingPersona);
        }, 800);
    },
    
    // AI主动发送好友申请
    async sendAIFriendRequest(persona) {
        const config = await SettingsManager.getAiConfig();
        if (!config.apiUrl || !config.apiKey) {
            console.error('AI配置未设置');
            return;
        }
        
        try {
            // 获取用户城市信息
            const userCityData = window.getUserPersonaWithCity ? await window.getUserPersonaWithCity() : { fullInfo: '' };
            const cityContext = userCityData.fullInfo ? `\n对方信息：${userCityData.fullInfo}` : '';
            
            // 添加位置提示（仅在有有效城市数据时）
            const userCityRecord = await AppDB.appSettings.get('my_city');
            const userCity = userCityRecord?.value || '';
            const hasCityData = userCity && userCity !== '---' && userCity !== '未设置' && userCity.trim() !== '';
            let locationHint = '';
            
            if (hasCityData) {
                const aiRegion = (persona.region || '').trim() || userCity;
                locationHint = (aiRegion !== userCity) ? `\n（你在${aiRegion}，对方在${userCity}）` : '';
            }
            
            // 添加时间上下文
            const currentDate = window.VirtualCalendar ? VirtualCalendar.getCurrentDate() : new Date();
            const hour = currentDate.getHours();
            let timeOfDay = '';
            if (hour < 6) timeOfDay = '凌晨';
            else if (hour < 9) timeOfDay = '早上';
            else if (hour < 12) timeOfDay = '上午';
            else if (hour < 14) timeOfDay = '中午';
            else if (hour < 18) timeOfDay = '下午';
            else if (hour < 23) timeOfDay = '晚上';
            else timeOfDay = '深夜';
            
            // 生成人设的申请词
            const personaDesc = persona.mode === 'detailed' 
                ? `姓名：${persona.name}，性别：${persona.gender}，年龄：${persona.age}，性格：${persona.personality}，身份：${persona.identity}`
                : `姓名：${persona.name}，${persona.bio}`;
            
            const prompt = `你现在扮演这个人设：${personaDesc}${cityContext}${locationHint}
当前时间：${timeOfDay}
请以这个角色的身份，根据当前时间，真实地写一句添加微信好友时的验证申请词。
要求：
1. 符合这个角色的性格和身份
2. 自然真实，像真实的人在添加好友，符合时间段（例如凌晨不说"早上好"）
3. 简短，15字以内
4. 只返回申请词内容，不要有任何解释

申请词：`;
            
            const response = await window.callApiViaBridge(config.apiUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${config.apiKey}`
                },
                body: JSON.stringify({
                    model: config.modelName,
                    messages: [
                        { role: 'user', content: prompt }
                    ],
                    temperature: config.temperature || 0.8,
                    max_tokens: 100
                })
            });
            
            if (!response.ok) {
                const errText = await response.text().catch(() => response.statusText);
                throw new Error(`API请求失败 (HTTP ${response.status}): ${errText}`);
            }
            
            const data = await response.json();
            
            if (!data.choices || !data.choices[0]) {
                throw new Error('API返回数据格式错误: ' + JSON.stringify(data).substring(0, 300));
            }
            
            const requestMessage = data.choices[0].message.content.trim();
            
            // 添加到好友申请列表
            if (typeof FriendRequestManager !== 'undefined') {
                FriendRequestManager.addRequest(persona, requestMessage);
            }
            
        } catch (error) {
            console.error('生成好友申请失败:', error);
            // 失败时使用默认申请词
            if (typeof FriendRequestManager !== 'undefined') {
                FriendRequestManager.addRequest(persona, '你好，我想加你为好友');
            }
        }
    },
    
    // 拒绝好友申请
    rejectFriendRequest() {
        document.getElementById('friend-request-received-modal').style.display = 'none';
        vibrate();
    },
    
    // 通过好友申请
    acceptFriendRequest(persona) {
        document.getElementById('friend-request-received-modal').style.display = 'none';
        
        // 添加到微信联系人列表
        this.addToWechatContacts(persona);
        
        // 显示添加成功提示
        setTimeout(() => {
            this.showFriendAddedSuccess(persona);
        }, 300);
        
        vibrate();
    },
    
    // 添加到微信联系人列表
    async addToWechatContacts(persona) {
        // 检查是否已存在
        const existingContact = await AppDB.contacts
            .where('wechatId').equals(persona.wechatId)
            .first();
        if (existingContact) {
        // 调试日志已移除
            return;
        }
        
        // 添加新联系人（使用微信昵称作为显示名称）
        const displayName = persona.wechatName || persona.name;
        const contact = {
            id: Date.now(),
            name: displayName,
            wechatId: persona.wechatId,
            avatar: persona.avatar || displayName[0],
            persona: persona, // 保存完整人设信息
            addedTime: Date.now()
        };
        
        // APK: 同步 avatarPath
        if (persona.avatarPath) {
            contact.avatarPath = persona.avatarPath;
            contact.avatar = null; // 清空 base64
        }
        
        await AppDB.contacts.add(contact);
        
        // 刷新联系人列表显示
        await this.renderWechatContacts();
        // 刷新聊天列表显示 - 由 ChatManager 处理
        if (typeof ChatManager !== 'undefined' && ChatManager.renderWechatChatList) {
            await ChatManager.renderWechatChatList();
        }
    },
    
    // [已移除] renderWechatChatList 现在由 ChatManager 统一处理，避免重复事件绑定
    // 原函数位置保留此注释供参考
    // renderWechatChatList 已移至 ChatManager (wechat.js) 统一处理
    // 避免在同一 DOM 上重复绑定事件导致消息重复渲染
    
    // 显示聊天操作弹窗
    showChatActionPopup(chatItem, event) {
        const popup = document.getElementById('chat-action-popup');
        const chatId = parseInt(chatItem.dataset.chatId);
        const isGroup = chatItem.dataset.isGroup === 'true';
        const isPinned = chatItem.classList.contains('pinned');
        
        // 设置弹窗显示
        popup.style.display = 'block';
        
        // 智能定位：显示在聊天条目旁边（优先右侧）
        setTimeout(() => {
            const phoneFrame = document.querySelector('.phone-frame');
            if (!phoneFrame) {
                // 容错：手机框不存在时回退到居中
                popup.style.left = '50%';
                popup.style.top = '50%';
                popup.style.transform = 'translate(-50%, -50%)';
                return;
            }
            
            const chatRect = chatItem.getBoundingClientRect();
            const frameRect = phoneFrame.getBoundingClientRect();
            const popupWidth = popup.offsetWidth || 140;
            const popupHeight = popup.offsetHeight || 100;
            
            // 计算初始位置：聊天条目右侧，垂直居中
            let left = chatRect.right + 10;
            let top = chatRect.top + (chatRect.height / 2) - (popupHeight / 2);
            
            // 右侧边界检查
            if (left + popupWidth + 10 > frameRect.right) {
                left = chatRect.left - popupWidth - 10; // 改为左侧
            }
            
            // 左侧边界检查（极端情况）
            if (left < frameRect.left + 10) {
                left = chatRect.left + (chatRect.width / 2) - (popupWidth / 2);
                top = chatRect.top - popupHeight - 10; // 显示在上方
            }
            
            // 垂直边界检查
            if (top < frameRect.top + 60) { // 留出状态栏空间
                top = frameRect.top + 60;
            }
            if (top + popupHeight > frameRect.bottom - 10) {
                top = frameRect.bottom - popupHeight - 10;
            }
            
            // 应用定位
            popup.style.left = left + 'px';
            popup.style.top = top + 'px';
            popup.style.transform = 'none'; // 清除居中变换
        }, 0);
        
        // 切换置顶/取消置顶按钮显示
        const pinBtn = document.getElementById('chat-action-pin');
        const unpinBtn = document.getElementById('chat-action-unpin');
        if (isPinned) {
            pinBtn.style.display = 'none';
            unpinBtn.style.display = 'flex';
        } else {
            pinBtn.style.display = 'flex';
            unpinBtn.style.display = 'none';
        }
        
        // 保存当前操作的聊天信息
        popup.dataset.chatId = chatId;
        popup.dataset.isGroup = isGroup;
        
        // 点击其他地方关闭弹窗
        const closePopup = (e) => {
            if (!popup.contains(e.target)) {
                popup.style.display = 'none';
                document.removeEventListener('click', closePopup);
            }
        };
        setTimeout(() => {
            document.addEventListener('click', closePopup);
        }, 100);
    },
    
    // 初始化聊天操作弹窗事件
    initChatActionPopup() {
        const popup = document.getElementById('chat-action-popup');
        const pinBtn = document.getElementById('chat-action-pin');
        const unpinBtn = document.getElementById('chat-action-unpin');
        const deleteBtn = document.getElementById('chat-action-delete');
        
        if (pinBtn) {
            pinBtn.addEventListener('click', () => {
                this.togglePinChat(true);
                popup.style.display = 'none';
            });
        }
        
        if (unpinBtn) {
            unpinBtn.addEventListener('click', () => {
                this.togglePinChat(false);
                popup.style.display = 'none';
            });
        }
        
        if (deleteBtn) {
            deleteBtn.addEventListener('click', () => {
                this.deleteChatFromList();
                popup.style.display = 'none';
            });
        }
    },
    
    // 切换置顶状态
    async togglePinChat(pin) {
        const popup = document.getElementById('chat-action-popup');
        const chatId = parseInt(popup.dataset.chatId);
        const isGroup = popup.dataset.isGroup === 'true';
        
        if (pin) {
            // 添加置顶
            const existing = await AppDB.pinnedChats.where({ chatId: chatId }).first();
            if (!existing || existing.isGroup !== isGroup) {
                await AppDB.pinnedChats.add({ chatId: chatId, isGroup: isGroup });
            }
        } else {
            // 取消置顶
            await AppDB.pinnedChats.where({ chatId: chatId }).delete();
        }
        
        if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
        vibrate();
    },
    
    // 从聊天列表删除
    async deleteChatFromList() {
        const popup = document.getElementById('chat-action-popup');
        const chatId = parseInt(popup.dataset.chatId);
        const isGroup = popup.dataset.isGroup === 'true';
        
        if (isGroup) {
            // 群聊：标记为已删除，不清空聊天记录
            const group = await AppDB.groupChats.get(chatId);
            
            if (group) {
                await AppDB.groupChats.update(chatId, { isDeleted: true });
                
                // 同时从置顶列表移除
                await AppDB.pinnedChats.where({ chatId: chatId }).delete();
                
                // 更新群聊管理器
                if (typeof GroupChatManager !== 'undefined') {
                    GroupChatManager.loadGroupChats();
                }
            }
        } else {
            // 单聊：标记为已删除，不清空聊天记录
            const contact = await AppDB.contacts.get(chatId);
            
            if (contact) {
                await AppDB.contacts.update(chatId, { isDeleted: true });
            }
            
            // 同时从置顶列表移除
            await AppDB.pinnedChats.where({ chatId: chatId }).delete();
        }
        
        if (typeof ChatManager !== 'undefined') await ChatManager.renderWechatChatList();
        vibrate();
    },
    
    // 从聊天列表打开群聊
    async openGroupChatFromList(groupId) {
        const group = await AppDB.groupChats.get(groupId);
        if (!group) return;
        
        // 调用GroupChatManager的方法
        if (typeof GroupChatManager !== 'undefined') {
            GroupChatManager.openGroupChat(groupId);
        }
    },
    
    // 微信"我"页面个人卡片点击事件
    async initWechatMeProfile() {
        const meProfileCard = document.getElementById('me-profile-card');
        if (meProfileCard) {
            meProfileCard.addEventListener('click', () => {
                vibrate();
                // 打开专门的我的人设页面
                this.openUserPersonaPage();
            });
        }
        
        // 支付按钮点击事件
        const meWalletBtn = document.getElementById('me-wallet');
        if (meWalletBtn) {
            meWalletBtn.addEventListener('click', () => {
                vibrate();
                this.openWalletPage();
            });
        }
        
        // 加载并显示我的人设信息
        await this.loadUserPersonaDisplay();
        
        // 绑定我的人设页面的事件
        this.initUserPersonaPage();
    },
    
    // 打开支付页面
    async openWalletPage() {
        NavigationManager.navigate('wallet');
        await this.loadWalletBalance();
        // 触发钱包管理器更新数据
        if (typeof WalletManager !== 'undefined') {
            WalletManager.updateCardCount();
        }
    },
    
    // 加载钱包余额
    async loadWalletBalance() {
        const balanceRecord = await AppDB.appSettings.get('wallet_balance');
        const balance = balanceRecord?.value || '0.00';
        const balanceElement = document.getElementById('wallet-balance');
        if (balanceElement) {
            balanceElement.textContent = balance;
        }
    },

    // 打开我的人设页面
    async openUserPersonaPage() {
        const wechatPage = document.getElementById('wechat');
        const userPersonaPage = document.getElementById('user-persona');
        
        if (wechatPage && userPersonaPage) {
            wechatPage.classList.remove('active');
            userPersonaPage.classList.add('active');
            NavigationManager.push('user-persona');
        }
        
        // 加载数据到表单
        await this.loadUserPersonaForm();

        // 加载用户关系网计数
        this.loadUserRelationshipCount();
    },

    // 加载用户关系网计数
    async loadUserRelationshipCount() {
        const descEl = document.getElementById('user-relationship-entry-desc');
        if (!descEl) return;
        try {
            const list = await RelationshipManager.getByOwner('user', 'self');
            descEl.textContent = list.length > 0
                ? `已添加 ${list.length} 条关系`
                : '添加你的家人、朋友、同事等关系';
        } catch (e) {
            descEl.textContent = '添加你的家人、朋友、同事等关系';
        }
    },

    // 加载面具关系网计数
    async loadMaskRelationshipCount(personaId) {
        const descEl = document.getElementById('mask-relationship-entry-desc');
        if (!descEl) return;
        // 如果没传 personaId，从当前编辑人设获取
        if (!personaId && this.currentEditingIndex !== null && this.currentEditingIndex >= 0) {
            const persona = this.customPersonas[this.currentEditingIndex];
            personaId = persona?.id;
        }
        if (!personaId) return;
        try {
            const list = await RelationshipManager.getByOwner('mask', personaId);
            descEl.textContent = list.length > 0
                ? `已添加 ${list.length} 条关系`
                : '为你的面具身份添加社交关系';
        } catch (e) {
            descEl.textContent = '为你的面具身份添加社交关系';
        }
    },

    // 加载我的人设数据到微信"我"页面显示
    async loadUserPersonaDisplay() {
        const record = await AppDB.appSettings.get('my_persona');
        const myPersona = record?.value || {};
        const nicknameDisplay = document.getElementById('me-nickname-display');
        const wechatIdDisplay = document.getElementById('me-wechat-id-display');
        
        if (myPersona.wechatNickname && nicknameDisplay) {
            nicknameDisplay.textContent = myPersona.wechatNickname;
        }
        if (myPersona.wechatId && wechatIdDisplay) {
            wechatIdDisplay.textContent = `微信号: ${myPersona.wechatId}`;
        }
        
        // 加载微信"我"页面头像
        const meAvatar = document.getElementById('me-avatar-display');
        if (meAvatar && myPersona.avatar) {
            // 容器 .me-avatar-circle 实际是 10px 圆角方形 (styles.css:21314-21321)，名字虽叫 circle 是历史遗留。
            // img 必须用 10px 与容器对齐——否则容器空角处会露出 .me-profile-card 的白底，看起来就是个圆形头像。
            meAvatar.innerHTML = `<img src="${myPersona.avatar}" style="width: 60px; height: 60px; object-fit: cover; border-radius: 10px;">`;
        }
        
        // 加载朋友圈功能页头像
        const momentsAvatar = document.getElementById('moments-avatar');
        if (momentsAvatar && myPersona.avatar) {
            momentsAvatar.innerHTML = `<img src="${myPersona.avatar}" alt="头像">`;
            momentsAvatar.classList.add('has-image');
        }
        
        // 更新朋友圈功能页签名
        const momentsSignature = document.getElementById('moments-signature');
        if (momentsSignature) {
            if (myPersona.wechatSignature) {
                momentsSignature.textContent = myPersona.wechatSignature;
            } else if (myPersona.signature) {
                momentsSignature.textContent = myPersona.signature;
            } else {
                momentsSignature.textContent = '这里是个性签名';
            }
        }
        
        // 更新我的朋友圈页签名
        const myMomentsSignature = document.getElementById('my-moments-signature');
        if (myMomentsSignature) {
            if (myPersona.wechatSignature) {
                myMomentsSignature.textContent = myPersona.wechatSignature;
            } else if (myPersona.signature) {
                myMomentsSignature.textContent = myPersona.signature;
            } else {
                myMomentsSignature.textContent = '这里是个性签名';
            }
        }
    },

    // 初始化我的人设页面
    initUserPersonaPage() {
        // 头像上传点击
        const avatarUploadBox = document.getElementById('user-avatar-upload');
        if (avatarUploadBox) {
            avatarUploadBox.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openAvatarUploadModal();
                vibrate();
            });
        }

        // 模式切换
        const modeToggle = document.getElementById('user-persona-mode-toggle');
        if (modeToggle) {
            modeToggle.addEventListener('change', (e) => {
                const simpleMode = document.getElementById('user-simple-mode');
                const detailedMode = document.getElementById('user-detailed-mode');
                
                if (e.target.checked) {
                    simpleMode.style.display = 'none';
                    detailedMode.style.display = 'block';
                } else {
                    simpleMode.style.display = 'block';
                    detailedMode.style.display = 'none';
                }
                vibrate();
            });
        }

        // 保存按钮
        const saveBtn = document.getElementById('save-user-persona');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => {
                this.saveUserPersona();
            });
        }

        // 用户关系网入口
        const userRelBtn = document.getElementById('user-relationship-btn');
        if (userRelBtn) {
            userRelBtn.addEventListener('click', () => {
                vibrate();
                const nickname = document.getElementById('user-wechat-nickname')?.value?.trim() || '我';
                RelationshipManager.openRelationshipList('user', 'self', nickname);
            });
        }

        // 初始化头像上传弹窗
        this.initAvatarUploadModal();
    },

    // 打开头像上传弹窗
    openAvatarUploadModal() {
        const modal = document.getElementById('avatar-upload-modal');
        if (modal) {
            // 使用 .active 类来触发动画
            modal.classList.add('active');
            modal.style.display = 'flex';
            
            // 强制设置 modal-content 的样式以修复透明度问题
            const modalContent = modal.querySelector('.modal-content');
            if (modalContent) {
                modalContent.style.opacity = '1';
                modalContent.style.transform = 'translateY(0)';
            }
        }
    },

    // 初始化头像上传弹窗
    initAvatarUploadModal() {
        const modal = document.getElementById('avatar-upload-modal');
        
        // 防止重复初始化
        if (modal && modal.dataset.initialized === 'true') {
            return;
        }
        
        const closeBtn = document.getElementById('close-avatar-modal');
        const cancelBtn = document.getElementById('cancel-avatar-upload');
        const confirmBtn = document.getElementById('confirm-avatar-upload');
        const fileInput = document.getElementById('avatar-file-input');
        const uploadArea = document.getElementById('avatar-file-upload-area');
        const urlInput = document.getElementById('avatar-url-input');
        
        // 暂存选中的文件
        let selectedFile = null;

        // 关闭弹窗
        const closeModal = () => {
            modal.classList.remove('active');
            modal.style.display = 'none';
            // 重置状态
            fileInput.value = '';
            urlInput.value = '';
            selectedFile = null;
            document.getElementById('avatar-selected-file-info').style.display = 'none';
        };

        if (closeBtn) closeBtn.addEventListener('click', closeModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
        
        // 阻止 modal-content 的点击事件冒泡
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.addEventListener('click', (e) => {
                e.stopPropagation();
            });
        }
        
        // 标记已初始化
        modal.dataset.initialized = 'true';

        // 类型切换
        const sourceOptions = modal.querySelectorAll('.source-option');
        sourceOptions.forEach(option => {
            option.addEventListener('click', () => {
                sourceOptions.forEach(opt => opt.classList.remove('active'));
                option.classList.add('active');
                
                const type = option.dataset.type;
                const fileGroup = modal.querySelector('.import-file-group');
                const urlGroup = modal.querySelector('.import-url-group');
                
                if (type === 'file') {
                    fileGroup.style.display = 'block';
                    urlGroup.style.display = 'none';
                } else {
                    fileGroup.style.display = 'none';
                    urlGroup.style.display = 'block';
                }
                vibrate();
            });
        });

        // 文件上传区域点击
        if (uploadArea) {
            uploadArea.addEventListener('click', () => {
                fileInput.click();
            });
        }

        // 文件选择
        if (fileInput) {
            fileInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    selectedFile = file; // 保存文件引用
                    const fileInfo = document.getElementById('avatar-selected-file-info');
                    const fileNameDisplay = fileInfo.querySelector('.file-name-display');
                    fileNameDisplay.textContent = file.name;
                    fileInfo.style.display = 'flex';
                }
                e.target.value = ''; // 清空以便再次选择同一文件
            });
        }

        // 移除文件
        const removeBtn = document.getElementById('avatar-selected-file-info')?.querySelector('.file-remove-btn');
        if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                fileInput.value = '';
                selectedFile = null; // 清除文件引用
                document.getElementById('avatar-selected-file-info').style.display = 'none';
            });
        }

        // 确认上传
        if (confirmBtn) {
            confirmBtn.addEventListener('click', async () => {
                const activeType = modal.querySelector('.source-option.active').dataset.type;

                if (activeType === 'file') {
                    if (!selectedFile) {
                        alert('请选择图片文件');
                        return;
                    }
                    try {
                        const dataUrl = await compressImageFile(selectedFile, 800, 0.8);
                        await this.updateUserAvatar(dataUrl);
                        closeModal();
                    } catch (err) {
                        // 失败则回退为原始读取
                        const reader = new FileReader();
                        reader.onload = async (e) => { await this.updateUserAvatar(e.target.result); closeModal(); };
                        reader.readAsDataURL(selectedFile);
                    }
                } else {
                    const url = urlInput.value.trim();
                    if (!url) {
                        alert('请输入图片URL');
                        return;
                    }

                    await this.updateUserAvatar(url);
                    closeModal();
                }
                vibrate();
            });
        }
    },

    // 更新用户头像
    async updateUserAvatar(avatarData) {
        // 保存头像到IndexedDB
        const record = await AppDB.appSettings.get('my_persona');
        const myPersona = record?.value || {};
        myPersona.avatar = avatarData;
        await AppDB.appSettings.put({ key: 'my_persona', value: myPersona });

        // 更新页面显示
        const avatarPreview = document.getElementById('user-avatar-preview');
        if (avatarPreview) {
            avatarPreview.innerHTML = `<img src="${avatarData}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 8px;">`;
        }

        // 更新微信"我"页面的头像
        const meAvatar = document.getElementById('me-avatar-display');
        if (meAvatar) {
            // 容器 .me-avatar-circle 实际是 10px 圆角方形 (styles.css:21314-21321)，img 用 10px 与容器对齐
            meAvatar.innerHTML = `<img src="${avatarData}" style="width: 60px; height: 60px; object-fit: cover; border-radius: 10px;">`;
        }

        // 更新朋友圈功能页的头像
        const momentsAvatar = document.getElementById('moments-avatar');
        if (momentsAvatar) {
            momentsAvatar.innerHTML = `<img src="${avatarData}" alt="头像">`;
            momentsAvatar.classList.add('has-image');
        }
        
        // 更新"我的朋友圈"页的头像
        const myMomentsAvatar = document.getElementById('my-moments-avatar');
        if (myMomentsAvatar) {
            myMomentsAvatar.innerHTML = `<img src="${avatarData}" alt="头像">`;
        }

        alert('头像已更新');
    },

    // 加载我的人设数据到表单
    async loadUserPersonaForm() {
        const record = await AppDB.appSettings.get('my_persona');
        const myPersona = record?.value || {};
        
        // 加载微信信息
        if (myPersona.wechatNickname) {
            document.getElementById('user-wechat-nickname').value = myPersona.wechatNickname || '';
        }
        if (myPersona.wechatId) {
            document.getElementById('user-wechat-id').value = myPersona.wechatId || '';
        }
        if (myPersona.wechatSignature) {
            document.getElementById('user-wechat-signature').value = myPersona.wechatSignature || '';
        }

        // 加载人设信息
        if (myPersona.mode === 'detailed') {
            // 切换到详细模式
            document.getElementById('user-persona-mode-toggle').checked = true;
            document.getElementById('user-simple-mode').style.display = 'none';
            document.getElementById('user-detailed-mode').style.display = 'block';
            
            // 填充详细信息
            document.getElementById('user-detailed-name').value = myPersona.name || '';
            document.getElementById('user-detailed-gender').value = myPersona.gender || '';
            document.getElementById('user-detailed-age').value = myPersona.age || '';
            document.getElementById('user-detailed-birthday').value = myPersona.birthday || '';
            document.getElementById('user-detailed-identity').value = myPersona.identity || '';
            document.getElementById('user-detailed-nickname').value = myPersona.nickname || '';
            document.getElementById('user-detailed-personality').value = myPersona.personality || '';
            document.getElementById('user-detailed-appearance').value = myPersona.appearance || '';
            document.getElementById('user-detailed-communication').value = myPersona.communication_style || '';
            document.getElementById('user-detailed-lifestyle').value = myPersona.lifestyle || '';
            document.getElementById('user-detailed-background').value = myPersona.background || '';
            document.getElementById('user-detailed-sexual').value = myPersona.nsfw_info || '';
        } else {
            // 简单模式
            document.getElementById('user-persona-mode-toggle').checked = false;
            document.getElementById('user-simple-mode').style.display = 'block';
            document.getElementById('user-detailed-mode').style.display = 'none';
            
            document.getElementById('user-simple-description').value = myPersona.bio || '';
        }
        
        // 加载头像预览
        if (myPersona.avatar) {
            const avatarPreview = document.getElementById('user-avatar-preview');
            if (avatarPreview) {
                avatarPreview.innerHTML = `<img src="${myPersona.avatar}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 8px;">`;
            }
        }
    },

    // 保存我的人设
    async saveUserPersona() {
        // 先读取现有数据，保留头像
        const existingRecord = await AppDB.appSettings.get('my_persona');
        const existingPersona = existingRecord?.value || {};
        
        // 获取微信信息
        const wechatNickname = document.getElementById('user-wechat-nickname').value.trim();
        const wechatId = document.getElementById('user-wechat-id').value.trim();
        const wechatSignature = document.getElementById('user-wechat-signature').value.trim();

        if (!wechatNickname || !wechatId) {
            alert('请填写微信昵称和微信号');
            return;
        }

        // 获取人设信息
        const modeToggle = document.getElementById('user-persona-mode-toggle');
        let persona = {
            wechatNickname,
            wechatId,
            wechatSignature,
            avatar: existingPersona.avatar || '',
            timestamp: Date.now()
        };

        if (modeToggle.checked) {
            // 详细模式
            persona.mode = 'detailed';
            persona.name = document.getElementById('user-detailed-name').value.trim();
            persona.gender = document.getElementById('user-detailed-gender').value.trim();
            persona.age = document.getElementById('user-detailed-age').value.trim();
            persona.birthday = document.getElementById('user-detailed-birthday').value.trim();
            persona.identity = document.getElementById('user-detailed-identity').value.trim();
            persona.nickname = document.getElementById('user-detailed-nickname').value.trim();
            persona.personality = document.getElementById('user-detailed-personality').value.trim();
            persona.appearance = document.getElementById('user-detailed-appearance').value.trim();
            persona.communication_style = document.getElementById('user-detailed-communication').value.trim();
            persona.lifestyle = document.getElementById('user-detailed-lifestyle').value.trim();
            persona.background = document.getElementById('user-detailed-background').value.trim();
            persona.nsfw_info = document.getElementById('user-detailed-sexual').value.trim();
        } else {
            // 简单模式
            persona.mode = 'simple';
            persona.bio = document.getElementById('user-simple-description').value.trim();
            
            if (!persona.bio) {
                alert('请填写人设描述');
                return;
            }
        }

        // 保存到IndexedDB
        await AppDB.appSettings.put({ key: 'my_persona', value: persona });

        // 更新微信"我"页面的显示
        await this.loadUserPersonaDisplay();

        // 显示成功提示
        const saveBtn = document.getElementById('save-user-persona');
        if (saveBtn) {
            const originalText = saveBtn.textContent;
            saveBtn.textContent = '保存成功！';
            saveBtn.style.background = '#30d158';
            
            setTimeout(() => {
                saveBtn.textContent = originalText;
                saveBtn.style.background = '';
                
                // 返回微信页面
                const userPersonaPage = document.getElementById('user-persona');
                const wechatPage = document.getElementById('wechat');
                
                if (userPersonaPage && wechatPage) {
                    userPersonaPage.classList.remove('active');
                    wechatPage.classList.add('active');
                    NavigationManager.pop();
                }
            }, 1000);
        }
    },
    
    // 渲染微信联系人列表
    async renderWechatContacts() {
        const allContacts = await AppDB.contacts.toArray();
        const contactsList = document.querySelector('#wechat-contacts .contacts-list');
        
        if (!contactsList) return;
        
        // 过滤已删除的联系人（包括完全删除和保留聊天记录删除的）
        const contacts = allContacts.filter(c => !c.isDeleted && !c.personaDeleted);
        
        // 保留特殊项（新的朋友、群聊、标签）
        const specialItems = contactsList.querySelector('.contact-group');
        
        // 如果有联系人，添加联系人列表
        if (contacts.length > 0) {
            let contactsHtml = '';
            for (const contact of contacts) {
                // 获取头像URL
                let avatarUrl = contact.avatar;
                
                const avatarHtml = avatarUrl && avatarUrl.startsWith('data:image')
                    ? `<img src="${avatarUrl}" alt="${contact.name}" style="width: 100%; height: 100%; object-fit: cover; border-radius: 6px;">` 
                    : `<div style="width:100%;height:100%;background:#f8f8f8;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#999;font-size:18px;font-weight:600;">${contact.avatar || (contact.name ? contact.name[0] : '?')}</div>`;
                contactsHtml += `
                    <div class="contact-item" data-contact-id="${contact.id}">
                        <div class="contact-avatar">${avatarHtml}</div>
                        <div class="contact-info">
                            <div class="contact-name">${contact.name}</div>
                        </div>
                    </div>
                `;
            }
            
            // 检查是否已有联系人组
            let contactGroup = contactsList.querySelector('.contact-group.friends');
            if (!contactGroup) {
                contactGroup = document.createElement('div');
                contactGroup.className = 'contact-group friends';
                contactsList.appendChild(contactGroup);
            }
            contactGroup.innerHTML = contactsHtml;
            
            // 绑定点击事件
            contactGroup.querySelectorAll('.contact-item').forEach(item => {
                item.addEventListener('click', () => {
                    const contactId = parseInt(item.dataset.contactId);
                    this.openContactDetail(contactId);
                    vibrate();
                });
            });
        } else {
            // 没有联系人时，清空联系人列表DOM
            const contactGroup = contactsList.querySelector('.contact-group.friends');
            if (contactGroup) {
                contactGroup.innerHTML = '';
            }
        }
    },
    
    // openContactChat 已移至 ChatManager (wechat.js) 统一处理
    // 此处保留代理方法以保持兼容性
    async openContactChat(contactId) {
        // 代理到 ChatManager，避免重复实现
        if (typeof ChatManager !== 'undefined' && ChatManager.openContactChat) {
            return ChatManager.openContactChat(contactId);
        } else {
            console.error('[MeetManager] ChatManager.openContactChat 不可用');
        }
    },

    // 打开联系人详情页面
    async openContactDetail(contactId) {
        const contact = await AppDB.contacts.get(contactId);
        
        if (contact && window.ContactDetailManager) {
            ContactDetailManager.show(contact);
        }
    },
    
    // 显示好友添加成功
    showFriendAddedSuccess(persona) {
        const modal = document.getElementById('friend-added-modal');
        modal.style.display = 'flex';
        
        // 保存好友信息，用于后续聊天
        this.currentFriend = persona;
    }
};
// 
// MeetManager 包含以下主要方法：
// - init() - 初始化
// - generateCards() - 生成AI交友卡片
// - renderCurrentCard() - 渲染当前卡片
// - handleLike() - 处理喜欢
// - handlePass() - 处理拒绝
// - saveCustomPersona() - 保存自定义人设
// - editCustomPersona() - 编辑自定义人设
// - deleteCustomPersona() - 删除自定义人设
// - searchWechatId() - 搜索微信号
// - sendFriendRequest() - 发送好友申请
// - sendAIFriendRequest() - AI主动发送好友申请
// - addToWechatContacts() - 添加到微信联系人
// - renderWechatContacts() - 渲染微信联系人列表
// - renderWechatChatList() - 渲染微信聊天列表
// - openContactChat() - 打开联系人聊天
// - initWechatMeProfile() - 初始化微信"我"页面
// - 等等...


// ===== 请在此处粘贴 WorldbookManager 代码 =====
const WorldbookManager = {
    currentEditingId: null, // 当前编辑的世界书ID
    currentMode: 'simple',  // 当前编辑模式: 'simple' 或 'entries'
    currentEntries: [],     // 当前条目数组
    currentCategoryFilter: null, // 当前分类筛选 (null=全部, ''=未分类, 其他=分类名)
    isMultiSelectMode: false,    // 是否处于多选模式
    selectedWorldbookIds: [],    // 已选中的世界书ID数组
    
    init() {
        // 初始化世界书列表
        this.loadWorldbooks();
        
        // 绑定添加世界书按钮
        const addBtn = document.getElementById('add-worldbook-btn');
        if (addBtn) {
            addBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
        // 调试日志已移除
                this.showCreateModal();
                vibrate();
            };
        } else {
            console.error('未找到add-worldbook-btn按钮');
        }
        
        // 绑定导入按钮
        const importBtn = document.getElementById('worldbook-import-btn');
        if (importBtn) {
            importBtn.onclick = () => {
                this.importWorldbook();
                vibrate();
            };
        }
        
        // 绑定导出按钮
        const exportBtn = document.getElementById('worldbook-export-btn');
        if (exportBtn) {
            exportBtn.onclick = () => {
                this.exportWorldbook();
                vibrate();
            };
        }
        
        // 绑定分类按钮
        const categoryBtn = document.getElementById('worldbook-category-btn');
        if (categoryBtn) {
            categoryBtn.onclick = () => {
                this.showCategoryMenu();
                vibrate();
            };
        }
        
        // 绑定筛选按钮
        const filterBtn = document.getElementById('worldbook-filter-btn');
        if (filterBtn) {
            filterBtn.onclick = () => {
                this.showFilterModal();
                vibrate();
            };
        }
        
        // 绑定世界书编辑器的保存按钮
        const saveBtn = document.querySelector('.save-worldbook-btn');
        if (saveBtn) {
            saveBtn.onclick = () => {
                this.saveWorldbook();
                vibrate();
            };
        }
        
        // 绑定世界书编辑器的删除按钮
        const deleteBtn = document.querySelector('.delete-worldbook-btn');
        if (deleteBtn) {
            deleteBtn.onclick = () => {
                this.deleteWorldbook();
                vibrate();
            };
        }
        
        // 绑定模式切换按钮
        const modeSwitch = document.getElementById('worldbook-mode-switch');
        if (modeSwitch) {
            modeSwitch.querySelectorAll('.mode-btn').forEach(btn => {
                btn.onclick = () => {
                    this.switchEditorMode(btn.dataset.mode);
                    vibrate();
                };
            });
        }
        
        // 绑定添加条目按钮
        const addEntryBtn = document.getElementById('add-entry-btn');
        if (addEntryBtn) {
            addEntryBtn.onclick = () => {
                this.addEntry();
                vibrate();
            };
        }
    },
    
    // 获取所有世界书
    async getWorldbooks() {
        const worldbooks = await AppDB.worldbooks.toArray();
        return worldbooks || [];
    },
    
    // 保存世界书列表
    async saveWorldbooks(worldbooks) {
        await AppDB.worldbooks.clear();
        if (worldbooks && worldbooks.length > 0) {
            await AppDB.worldbooks.bulkPut(worldbooks);
        }
    },
    
    // 加载并显示世界书列表
    async loadWorldbooks() {
        let worldbooks = await this.getWorldbooks();
        const listContainer = document.getElementById('worldbook-list');
        
        if (!listContainer) return;
        
        // 根据筛选条件过滤
        if (this.currentCategoryFilter !== null) {
            if (this.currentCategoryFilter === '') {
                // 筛选未分类
                worldbooks = worldbooks.filter(b => !b.category || b.category === '');
            } else {
                // 筛选指定分类
                worldbooks = worldbooks.filter(b => b.category === this.currentCategoryFilter);
            }
        }
        
        // 更新筛选按钮状态
        this.updateFilterButtonState();
        
        if (worldbooks.length === 0) {
            const filterText = this.currentCategoryFilter !== null 
                ? `“${this.currentCategoryFilter || '未分类'}”分类下暂无世界书`
                : '暂无世界书';
            listContainer.innerHTML = `
                <div class="worldbook-empty-state">
                    <div class="worldbook-empty-icon"></div>
                    <div class="empty-text">${filterText}</div>
                    <div class="empty-hint">点击右上角+号创建</div>
                </div>
            `;
            return;
        }
        
        listContainer.innerHTML = worldbooks.map(book => {
            const isSelected = this.selectedWorldbookIds.includes(Number(book.id));
            return `
                <div class="worldbook-card ${isSelected ? 'selected' : ''}" data-id="${book.id}">
                    <span class="card-check">✓</span>
                    <h3 class="worldbook-card-title">${this.escapeHtml(book.name) || '未命名世界书'}</h3>
                    <div class="worldbook-card-preview">${this.escapeHtml(this.getPreview(book))}</div>
                    <div class="worldbook-card-date">${this.formatDate(book.timestamp)}</div>
                </div>
            `;
        }).join('');
        
        // 绑定事件
        this.bindWorldbookCardEvents();
    },
    
    // 绑定世界书卡片事件（支持长按多选）
    bindWorldbookCardEvents() {
        document.querySelectorAll('.worldbook-card').forEach(card => {
            let longPressTimer = null;
            let touchMoved = false;
            
            const handleLongPress = () => {
                vibrate();
                const id = Number(card.getAttribute('data-id'));
                this.enterMultiSelectMode(id);
            };
            
            const handleClick = () => {
                const id = Number(card.getAttribute('data-id'));
                if (this.isMultiSelectMode) {
                    this.toggleWorldbookSelection(id);
                } else {
                    this.openEditor(id);
                }
                vibrate();
            };
            
            // 触摸事件（移动端）
            card.addEventListener('touchstart', (e) => {
                touchMoved = false;
                longPressTimer = setTimeout(() => {
                    if (!touchMoved) {
                        handleLongPress();
                    }
                }, 500);
            });
            
            card.addEventListener('touchend', (e) => {
                clearTimeout(longPressTimer);
            });
            
            card.addEventListener('touchmove', () => {
                touchMoved = true;
                clearTimeout(longPressTimer);
            });
            
            // 点击事件
            card.onclick = (e) => {
                if (!touchMoved) {
                    handleClick();
                }
            };
            
            // 鼠标事件（PC端测试）
            card.addEventListener('mousedown', (e) => {
                touchMoved = false;
                longPressTimer = setTimeout(() => {
                    if (!touchMoved) {
                        handleLongPress();
                    }
                }, 500);
            });
            
            card.addEventListener('mouseup', () => {
                clearTimeout(longPressTimer);
            });
            
            card.addEventListener('mousemove', () => {
                touchMoved = true;
                clearTimeout(longPressTimer);
            });
        });
    },
    
    // 进入多选模式
    enterMultiSelectMode(initialId) {
        this.isMultiSelectMode = true;
        this.selectedWorldbookIds = [initialId];
        
        // 切换头部显示
        const normalHeader = document.getElementById('worldbook-normal-header');
        const multiSelectHeader = document.getElementById('worldbook-multiselect-header');
        if (normalHeader) normalHeader.style.display = 'none';
        if (multiSelectHeader) multiSelectHeader.style.display = 'flex';
        
        // 绑定多选模式按钮事件
        const cancelBtn = document.getElementById('multiselect-cancel-btn');
        const deleteBtn = document.getElementById('multiselect-delete-btn');
        
        if (cancelBtn) {
            cancelBtn.onclick = () => {
                this.exitMultiSelectMode();
                vibrate();
            };
        }
        
        if (deleteBtn) {
            deleteBtn.onclick = () => {
                this.deleteSelectedWorldbooks();
                vibrate();
            };
        }
        
        // 更新UI
        this.updateMultiSelectUI();
        this.loadWorldbooks();
    },
    
    // 退出多选模式
    exitMultiSelectMode() {
        this.isMultiSelectMode = false;
        this.selectedWorldbookIds = [];
        
        // 切换头部显示
        const normalHeader = document.getElementById('worldbook-normal-header');
        const multiSelectHeader = document.getElementById('worldbook-multiselect-header');
        if (normalHeader) normalHeader.style.display = 'flex';
        if (multiSelectHeader) multiSelectHeader.style.display = 'none';
        
        // 重新加载列表
        this.loadWorldbooks();
    },
    
    // 切换卡片选中状态
    toggleWorldbookSelection(id) {
        const index = this.selectedWorldbookIds.indexOf(id);
        if (index > -1) {
            this.selectedWorldbookIds.splice(index, 1);
        } else {
            this.selectedWorldbookIds.push(id);
        }
        
        // 如果没有选中的了，退出多选模式
        if (this.selectedWorldbookIds.length === 0) {
            this.exitMultiSelectMode();
            return;
        }
        
        // 更新UI
        this.updateMultiSelectUI();
        
        // 更新卡片样式
        const card = document.querySelector(`.worldbook-card[data-id="${id}"]`);
        if (card) {
            card.classList.toggle('selected', this.selectedWorldbookIds.includes(id));
        }
    },
    
    // 更新多选模式UI
    updateMultiSelectUI() {
        const countEl = document.getElementById('multiselect-count');
        if (countEl) {
            countEl.textContent = `已选择 ${this.selectedWorldbookIds.length} 个`;
        }
    },
    
    // 批量删除选中的世界书
    async deleteSelectedWorldbooks() {
        if (this.selectedWorldbookIds.length === 0) return;
        
        const count = this.selectedWorldbookIds.length;
        if (!confirm(`确定要删除选中的 ${count} 个世界书吗？此操作不可恢复。`)) {
            return;
        }
        
        try {
            // 逐个删除
            for (const id of this.selectedWorldbookIds) {
                await AppDB.worldbooks.delete(id);
            }
            
            alert(`已删除 ${count} 个世界书`);
            this.exitMultiSelectMode();
        } catch (error) {
            console.error('批量删除失败:', error);
            alert('删除失败，请重试');
        }
    },
    
    // 格式化日期
    formatDate(timestamp) {
        const date = new Date(timestamp);
        const month = date.getMonth() + 1;
        const day = date.getDate();
        return `${month}月${day}日`;
    },
    
    // 获取内容预览
    getPreview(book) {
        // 优先检查是否有条目（不再依赖 useEntries 标记）
        if (book.entries && book.entries.length > 0) {
            // 条目模式：显示条目数量和第一个条目的关键词或标题
            const entryCount = book.entries.length;
            const firstEntry = book.entries[0];
            // 优先显示关键词，如果没有则显示 comment（条目标题）
            const displayText = firstEntry.keys || firstEntry.comment || '';
            return `${entryCount}个条目 · ${displayText.substring(0, 30)}${displayText.length > 30 ? '...' : ''}`;
        }
        
        // 简单模式：显示内容预览
        const content = book.content || '';
        if (!content) return '暂无内容';
        const preview = content.substring(0, 60);
        return preview + (content.length > 60 ? '...' : '');
    },
    
    // 打开编辑器
    async openEditor(id, initialName = '') {
        this.currentEditingId = id;
        
        const nameInput = document.getElementById('worldbook-name');
        const contentInput = document.getElementById('worldbook-content');
        const categorySelect = document.getElementById('worldbook-category');
        const prioritySelect = document.getElementById('worldbook-priority');
        const deleteBtn = document.querySelector('.delete-worldbook-btn');
        
        // 加载分类列表
        await this.loadCategoryOptions();
        
        if (id) {
            // 编辑现有世界书
            const worldbooks = await this.getWorldbooks();
            const book = worldbooks.find(b => b.id == id);
            
            if (book) {
                nameInput.value = book.name || '';
                contentInput.value = book.content || '';
                categorySelect.value = book.category || '';
                prioritySelect.value = book.priority || 'middle';
                
                // 加载条目模式数据（确保每个条目有id、enabled和comment字段）
                // 只要有条目就进入条目模式，不依赖 useEntries 标记
                const hasEntries = book.entries && book.entries.length > 0;
                
                if (hasEntries) {
                    this.currentEntries = book.entries.map((entry, index) => ({
                        id: entry.id || (Date.now() + index),
                        keys: entry.keys || '',
                        comment: entry.comment || '',
                        content: entry.content || '',
                        enabled: entry.enabled !== false
                    }));
                    this.switchEditorMode('entries');
                } else {
                    this.currentEntries = [];
                    this.switchEditorMode('simple');
                }
            }
            
            // 显示删除按钮
            if (deleteBtn) deleteBtn.style.display = 'block';
        } else {
            // 创建新世界书
            nameInput.value = initialName;
            contentInput.value = '';
            categorySelect.value = '';
            prioritySelect.value = 'middle';
            
            // 重置条目数据
            this.currentEntries = [];
            this.switchEditorMode('simple');
            
            // 隐藏删除按钮
            if (deleteBtn) deleteBtn.style.display = 'none';
        }
        
        // 绑定简单模式内容输入框的事件（用于实时更新字数统计）
        if (contentInput) {
            contentInput.oninput = () => {
                this.updateWordCount();
            };
        }

        // 切换"强制档"时显示/隐藏 OOC 风险提示
        const priorityHint = document.getElementById('worldbook-priority-hint');
        const updatePriorityHint = () => {
            if (priorityHint) {
                priorityHint.style.display = prioritySelect.value === 'force' ? 'block' : 'none';
            }
        };
        prioritySelect.onchange = updatePriorityHint;
        updatePriorityHint();

        // 显示编辑器页面
        // 调试日志已移除
        NavigationManager.navigate('worldbook-editor');
        // 调试日志已移除
    },
    
    // 保存世界书
    async saveWorldbook() {
        const nameInput = document.getElementById('worldbook-name');
        const contentInput = document.getElementById('worldbook-content');
        const categorySelect = document.getElementById('worldbook-category');
        const prioritySelect = document.getElementById('worldbook-priority');
        
        const name = nameInput.value.trim();
        const content = contentInput.value.trim();
        const category = categorySelect.value;
        const priority = prioritySelect.value;
        
        if (!name) {
            alert('请输入世界书名称');
            return;
        }
        
        // 收集条目数据
        const useEntries = this.currentMode === 'entries';
        const entries = this.collectEntries();
        
        // 验证：条目模式下至少要有一个有效条目（只需有内容即可）
        if (useEntries && entries.length === 0) {
            alert('条目模式下请至少添加一个有效条目（需要填写内容）');
            return;
        }
        
        // 简单模式下验证内容
        if (!useEntries && !content) {
            alert('请输入世界书内容');
            return;
        }
        
        const worldbooks = await this.getWorldbooks();
        
        if (this.currentEditingId) {
            // 更新现有世界书
            const index = worldbooks.findIndex(b => b.id == this.currentEditingId);
            if (index !== -1) {
                worldbooks[index] = {
                    ...worldbooks[index],  // 保留所有原有字段
                    name,
                    content,
                    category,
                    priority,
                    useEntries,
                    entries,
                    timestamp: Date.now()
                };
            }
        } else {
            // 创建新世界书
            const newBook = {
                id: Date.now(),
                name,
                content,
                category,
                priority: priority || 'middle',
                useEntries,
                entries,
                timestamp: Date.now()
            };
            worldbooks.push(newBook);
        }
        
        await this.saveWorldbooks(worldbooks);
        await this.loadWorldbooks();
        
        // 返回列表页面
        NavigationManager.navigate('worldbook');
    },
    
    // 删除世界书
    async deleteWorldbook() {
        if (!this.currentEditingId) return;
        
        if (!confirm('确定要删除这个世界书吗？')) return;
        
        const worldbooks = await this.getWorldbooks();
        const newWorldbooks = worldbooks.filter(b => b.id != this.currentEditingId);
        
        await this.saveWorldbooks(newWorldbooks);
        await this.loadWorldbooks();
        
        // 清理人设中的关联
        await this.removeWorldbookFromPersonas(this.currentEditingId);
        
        // 返回列表页面
        NavigationManager.navigate('worldbook');
    },
    
    // 从所有人设中移除世界书关联
    async removeWorldbookFromPersonas(worldbookId) {
        // 移除对方人设中的关联 (使用 AppDB.personas)
        const personas = await AppDB.personas.toArray();
        for (const persona of personas) {
            if (persona.linkedWorldbooks) {
                persona.linkedWorldbooks = persona.linkedWorldbooks.filter(id => id != worldbookId);
                await AppDB.personas.put(persona);
            }
        }
        
        // 移除用户人设中的关联
        const userPersonaRecord = await AppDB.appSettings.get('userPersona');
        if (userPersonaRecord?.value) {
            const persona = userPersonaRecord.value;
            if (persona.linkedWorldbooks) {
                persona.linkedWorldbooks = persona.linkedWorldbooks.filter(id => id != worldbookId);
                await AppDB.appSettings.put({ key: 'userPersona', value: persona });
            }
        }
    },
    
    // 加载人设的世界书列表（用于人设编辑页面）
    async loadPersonaWorldbooks(personaId) {
        const worldbooks = await this.getWorldbooks();
        const displayElement = document.getElementById('worldbook-selector-display');
        
        if (!displayElement) return;
        
        // 获取人设已关联的世界书
        let linkedWorldbooks = [];
        if (personaId === null || personaId === undefined) {
            linkedWorldbooks = [];
        } else if (personaId === 'user') {
            const userPersonaRecord = await AppDB.appSettings.get('userPersona');
            if (userPersonaRecord?.value) {
                const persona = userPersonaRecord.value;
                linkedWorldbooks = persona.linkedWorldbooks || [];
            }
        } else if (typeof personaId === 'number' && MeetManager.customPersonas[personaId]) {
            const persona = MeetManager.customPersonas[personaId];
            linkedWorldbooks = persona.linkedWorldbooks || [];
        }
        
        // 更新显示文本
        await this.updateWorldbookSelectorDisplay(linkedWorldbooks);
        
        // 绑定点击事件打开弹窗
        displayElement.onclick = () => {
            this.openWorldbookSelectorModal(personaId, linkedWorldbooks);
        };
    },
    
    // 更新世界书选择器显示文本
    async updateWorldbookSelectorDisplay(linkedWorldbooks) {
        const displayElement = document.getElementById('worldbook-selector-display');
        const textElement = displayElement.querySelector('.worldbook-selector-text');
        
        if (!textElement) return;
        
        const worldbooks = await this.getWorldbooks();
        
        if (linkedWorldbooks.length === 0) {
            // 无论是否有世界书，未选择时都显示"点击选择世界书"
            textElement.textContent = '点击选择世界书';
            textElement.classList.remove('has-selection');
        } else {
            const selectedNames = linkedWorldbooks
                .map(id => {
                    const book = worldbooks.find(b => b.id === id);
                    return book ? book.name : null;
                })
                .filter(name => name !== null);
            
            if (selectedNames.length > 0) {
                textElement.textContent = selectedNames.join('、');
                textElement.classList.add('has-selection');
            } else {
                // 如果已关联的世界书已被删除，显示默认文本
                textElement.textContent = '点击选择世界书';
                textElement.classList.remove('has-selection');
            }
        }
    },
    
    // 打开世界书选择弹窗
    async openWorldbookSelectorModal(personaId, linkedWorldbooks) {
        const modal = document.getElementById('worldbook-selector-modal');
        const listContainer = document.getElementById('worldbook-selector-list');
        const worldbooks = await this.getWorldbooks();
        
        if (!modal || !listContainer) return;
        
        // 清空列表
        listContainer.innerHTML = '';
        
        if (worldbooks.length === 0) {
            listContainer.innerHTML = '<div class="worldbook-selector-empty">暂无可用世界书<br>请先在世界书APP中创建</div>';
        } else {
            // 渲染世界书选项
            worldbooks.forEach(book => {
                const isSelected = linkedWorldbooks.includes(book.id);
                const item = document.createElement('div');
                item.className = 'worldbook-selector-item' + (isSelected ? ' selected' : '');
                item.dataset.id = book.id;
                item.innerHTML = `
                    <div class="worldbook-selector-checkbox"></div>
                    <div class="worldbook-selector-info">
                        <div class="worldbook-selector-name">${this.escapeHtml(book.name)}</div>
                        ${book.description ? `<div class="worldbook-selector-desc">${this.escapeHtml(book.description)}</div>` : ''}
                    </div>
                `;
                
                // 点击切换选中状态
                item.onclick = () => {
                    item.classList.toggle('selected');
                };
                
                listContainer.appendChild(item);
            });
        }
        
        // 显示弹窗
        modal.style.display = 'flex';
        vibrate();
        
        // 绑定确定按钮
        const confirmBtn = document.getElementById('confirm-worldbook-selection');
        confirmBtn.onclick = async () => {
            const selectedItems = listContainer.querySelectorAll('.worldbook-selector-item.selected');
            const selectedIds = Array.from(selectedItems).map(item => parseInt(item.dataset.id));
            await this.savePersonaWorldbooks(personaId, selectedIds);
            await this.updateWorldbookSelectorDisplay(selectedIds);
            modal.style.display = 'none';
            vibrate();
        };
        
        // 绑定关闭按钮
        const closeBtn = document.getElementById('close-worldbook-selector');
        closeBtn.onclick = () => {
            modal.style.display = 'none';
            vibrate();
        };
        
        // 点击遮罩关闭
        modal.onclick = (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
                vibrate();
            }
        };
    },
    
    // 保存人设的世界书关联
    async savePersonaWorldbooks(personaId, linkedWorldbooks) {
        if (personaId === 'user') {
            const userPersonaRecord = await AppDB.appSettings.get('userPersona');
            if (userPersonaRecord?.value) {
                const persona = userPersonaRecord.value;
                persona.linkedWorldbooks = linkedWorldbooks;
                await AppDB.appSettings.put({ key: 'userPersona', value: persona });
            }
        } else if (typeof personaId === 'number' && MeetManager.customPersonas[personaId]) {
            MeetManager.customPersonas[personaId].linkedWorldbooks = linkedWorldbooks;
            await MeetManager.saveCustomPersonas();
        }
    },
    
    // 获取人设关联的世界书内容（用于AI聊天）
    // recentMessages: 最近的对话消息数组，用于条目模式的关键词匹配
    // personaId: 可以是 'user', 数组索引(number), 或数据库ID
    async getPersonaWorldbooksContent(personaId, recentMessages = [], options = {}) {
        const { includeForce = true } = options;
        let linkedWorldbooks = [];
        
        if (personaId === 'user') {
            const userPersonaRecord = await AppDB.appSettings.get('userPersona');
            if (userPersonaRecord?.value) {
                const persona = userPersonaRecord.value;
                linkedWorldbooks = persona.linkedWorldbooks || [];
            }
        } else if (typeof personaId === 'number') {
            // 先尝试从 MeetManager.customPersonas 数组获取（兼容数组索引调用方式）
            if (MeetManager.customPersonas && MeetManager.customPersonas[personaId]) {
                const persona = MeetManager.customPersonas[personaId];
                linkedWorldbooks = persona.linkedWorldbooks || [];
            } else {
                // 如果不是有效索引，尝试作为数据库ID从 personas 表查找
                const persona = await AppDB.personas.get(personaId);
                if (persona) {
                    linkedWorldbooks = persona.linkedWorldbooks || [];
                }
            }
        }
        
        if (linkedWorldbooks.length === 0) {
            return '';
        }
        
        const worldbooks = await this.getWorldbooks();

        // 按照强制、先、中、后的顺序排列；includeForce=false 时排除 force 书（由主聊天路径走顶置注入通道）
        const priorityOrder = { 'force': 0, 'first': 1, 'middle': 2, 'last': 3 };
        const linkedBooks = linkedWorldbooks
            .map(id => worldbooks.find(b => b.id == id))
            .filter(book => book && (includeForce || book.priority !== 'force'))
            .sort((a, b) => {
                const priorityA = priorityOrder[a.priority] || 2;
                const priorityB = priorityOrder[b.priority] || 2;
                return priorityA - priorityB;
            });
        
        const contents = [];
        
        for (const book of linkedBooks) {
            if (book.useEntries && book.entries && book.entries.length > 0) {
                // 条目模式：检查关键词匹配
                const matchedContents = this.matchEntries(book.entries, recentMessages);
                if (matchedContents.length > 0) {
                    contents.push(`【世界书：${book.name}】\n${matchedContents.join('\n\n')}`);
                }
            } else if (book.content) {
                // 简单模式：直接注入
                contents.push(`【世界书：${book.name}】\n${book.content}`);
            }
        }
        
        return contents.length > 0 ? '\n\n' + contents.join('\n\n') : '';
    },

    // 获取人设关联的"强制注入"世界书内容（priority='force'）
    // 用于走顶置必读注入通道
    async getPersonaWorldbookForceContent(personaId, recentMessages = []) {
        let linkedWorldbooks = [];

        if (personaId === 'user') {
            const userPersonaRecord = await AppDB.appSettings.get('userPersona');
            if (userPersonaRecord?.value) {
                linkedWorldbooks = userPersonaRecord.value.linkedWorldbooks || [];
            }
        } else if (typeof personaId === 'number') {
            if (MeetManager.customPersonas && MeetManager.customPersonas[personaId]) {
                linkedWorldbooks = MeetManager.customPersonas[personaId].linkedWorldbooks || [];
            } else {
                const persona = await AppDB.personas.get(personaId);
                if (persona) linkedWorldbooks = persona.linkedWorldbooks || [];
            }
        }

        if (linkedWorldbooks.length === 0) return '';

        const worldbooks = await this.getWorldbooks();
        const forceBooks = linkedWorldbooks
            .map(id => worldbooks.find(b => b.id == id))
            .filter(book => book && book.priority === 'force');

        if (forceBooks.length === 0) return '';

        const contents = [];
        for (const book of forceBooks) {
            if (book.useEntries && book.entries && book.entries.length > 0) {
                const matchedContents = this.matchEntries(book.entries, recentMessages);
                if (matchedContents.length > 0) {
                    contents.push(`【${book.name}】\n${matchedContents.join('\n\n')}`);
                }
            } else if (book.content) {
                contents.push(`【${book.name}】\n${book.content}`);
            }
        }

        return contents.length > 0 ? contents.join('\n\n') : '';
    },

    // 关键词匹配方法
    matchEntries(entries, recentMessages) {
        const matchedContents = [];
        const matchedIds = new Set(); // 防止重复
        
        // 合并最近消息的文本（可能为空）
        const messageText = (recentMessages || []).map(m => m.content || m.text || '').join(' ');
        
        for (const entry of entries) {
            // enabled 默认为 true（如果未定义），必须有内容
            if (entry.enabled === false || !entry.content) {
                continue;
            }
            if (matchedIds.has(entry.id)) continue;
            
            // 常驻条目：keys 为空、undefined 或只有空白字符，始终注入
            if (!entry.keys || entry.keys.trim() === '') {
                matchedContents.push(entry.content);
                matchedIds.add(entry.id);
                continue;
            }
            
            // 关键词匹配条目：需要有消息文本才能匹配
            if (messageText) {
                // 同时支持中文逗号和英文逗号分割
                const keywords = entry.keys.split(/[,，]/).map(k => k.trim()).filter(k => k);
                
                for (const keyword of keywords) {
                    // 不区分大小写的部分匹配
                    if (messageText.toLowerCase().includes(keyword.toLowerCase())) {
                        matchedContents.push(entry.content);
                        matchedIds.add(entry.id);
                        break; // 一个条目只添加一次
                    }
                }
            }
        }
        
        return matchedContents;
    },
    
    // 转义正则特殊字符
    escapeRegex(str) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    },
    
    // 切换编辑模式
    switchEditorMode(mode) {
        const simpleSection = document.getElementById('worldbook-simple-section');
        const entriesSection = document.getElementById('worldbook-entries-section');
        const modeBtns = document.querySelectorAll('.mode-btn');
        
        modeBtns.forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
        
        if (mode === 'simple') {
            if (simpleSection) simpleSection.style.display = 'block';
            if (entriesSection) entriesSection.style.display = 'none';
        } else {
            if (simpleSection) simpleSection.style.display = 'none';
            if (entriesSection) entriesSection.style.display = 'block';
            // 渲染条目列表
            this.renderEntries(this.currentEntries);
        }
        
        this.currentMode = mode;
        
        // 更新字数统计
        this.updateWordCount();
    },
    
    // 更新字数统计
    updateWordCount() {
        const statsEl = document.getElementById('worldbook-stats');
        if (!statsEl) return;
        
        if (this.currentMode === 'entries') {
            // 条目模式：统计条目数和总字数
            const entries = this.collectEntries();
            const totalChars = entries.reduce((sum, e) => sum + (e.content?.length || 0), 0);
            statsEl.innerHTML = `<span class="stats-text">条目：${entries.length} 个 · 总字数：${totalChars.toLocaleString()}</span>`;
        } else {
            // 简单模式：统计内容字数
            const content = document.getElementById('worldbook-content')?.value || '';
            statsEl.innerHTML = `<span class="stats-text">字数：${content.length.toLocaleString()}</span>`;
        }
    },
    
    // 渲染条目列表
    renderEntries(entries) {
        const container = document.getElementById('worldbook-entries-list');
        if (!container) return;
        
        if (!entries || entries.length === 0) {
            container.innerHTML = '<div class="entries-empty">暂无条目，点击上方按钮添加</div>';
            return;
        }
        
        const html = entries.map((entry, index) => {
            // 显示关键词，如果没有关键词则显示comment（条目标题）
            const displayKeys = entry.keys || '';
            const comment = entry.comment || '';
            // 如果没有关键词但有comment，在placeholder中提示
            const placeholder = displayKeys ? '关键词（逗号分隔）' : (comment ? `标题: ${comment.substring(0, 20)}...` : '关键词（逗号分隔，留空为常驻条目）');
            
            return `
            <div class="entry-card" data-entry-id="${entry.id}" data-comment="${this.escapeHtml(comment)}">
                <div class="entry-header">
                    <span class="entry-number">${index + 1}</span>
                    <input type="text" class="entry-keys-input" placeholder="${placeholder}" value="${this.escapeHtml(displayKeys)}">
                    <label class="entry-enabled-toggle">
                        <input type="checkbox" ${entry.enabled !== false ? 'checked' : ''}>
                        <span class="toggle-slider"></span>
                    </label>
                    <button class="entry-delete-btn" data-id="${entry.id}">×</button>
                </div>
                ${comment && !displayKeys ? `<div class="entry-comment">📌 ${this.escapeHtml(comment)}</div>` : ''}
                <div class="entry-body">
                    <textarea class="entry-content" placeholder="当对话出现关键词时注入的内容...">${this.escapeHtml(entry.content || '')}</textarea>
                </div>
            </div>
        `}).join('');
        
        container.innerHTML = html;
        
        // 绑定删除按钮事件
        container.querySelectorAll('.entry-delete-btn').forEach(btn => {
            btn.onclick = () => {
                const id = parseInt(btn.dataset.id);
                this.deleteEntry(id);
                vibrate();
            };
        });
        
        // 绑定条目内容输入事件（用于实时更新字数统计）
        container.querySelectorAll('.entry-content').forEach(textarea => {
            textarea.addEventListener('input', () => {
                this.updateWordCount();
            });
        });
    },
    
    // HTML转义辅助方法
    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },
    
    // 添加新条目
    addEntry() {
        const newEntry = {
            id: Date.now(),
            keys: '',
            content: '',
            enabled: true
        };
        this.currentEntries.push(newEntry);
        this.renderEntries(this.currentEntries);
        
        // 滚动到新条目
        const container = document.getElementById('worldbook-entries-list');
        if (container) {
            container.scrollTop = container.scrollHeight;
        }
        
        // 更新字数统计
        this.updateWordCount();
    },
    
    // 删除条目
    deleteEntry(entryId) {
        this.currentEntries = this.currentEntries.filter(e => e.id !== entryId);
        this.renderEntries(this.currentEntries);
        
        // 更新字数统计
        this.updateWordCount();
    },
    
    // 收集当前条目数据
    collectEntries() {
        const entries = [];
        document.querySelectorAll('.entry-card').forEach(card => {
            const id = parseInt(card.dataset.entryId);
            const keys = card.querySelector('.entry-keys-input').value.trim();
            const content = card.querySelector('.entry-content').value.trim();
            const enabled = card.querySelector('.entry-enabled-toggle input').checked;
            const comment = card.dataset.comment || '';  // 保留comment字段
            
            // 只要有内容就保留（支持没有关键词的常驻条目）
            if (content) {
                entries.push({ id, keys, content, enabled, comment });
            }
        });
        return entries;
    },
    
    // 导入世界书
    // 解析导入的数据（支持多种格式）
    // fileName: 可选的文件名，用于酒馆格式没有name字段时作为默认名称
    parseImportedData(data, fileName = '') {
        const results = [];
        
        // 格式1: 本系统数组格式 - 多本世界书
        if (Array.isArray(data)) {
            data.forEach(book => {
                if (book.name || book.content || (book.entries && book.entries.length > 0)) {
                    results.push(this.convertToLocalFormat(book));
                }
            });
            return results;
        }
        
        // 格式2: 酒馆格式 - entries 是对象 {uid: entry}
        if (data.entries && typeof data.entries === 'object' && !Array.isArray(data.entries)) {
            let entryIndex = 0;
            const entries = Object.values(data.entries).map(entry => {
                // 酒馆格式：key 是关键词数组，comment 是条目标题/描述
                const keyArray = Array.isArray(entry.key) ? entry.key : [];
                const keysStr = keyArray.join(', ');
                // 如果没有关键词，使用 comment 作为备用显示
                const comment = entry.comment || '';
                
                return {
                    id: Date.now() + (entryIndex++),
                    keys: keysStr,
                    comment: comment,  // 保存条目标题用于显示
                    content: entry.content || '',
                    enabled: entry.disable !== true  // 酒馆用 disable，我们用 enabled
                };
            }).filter(e => e.content);  // 只要有内容就保留
            
            // 酒馆格式通常没有顶级name字段，使用文件名作为默认名称
            const bookName = data.name || data.originalData?.name || data.title || fileName || '导入的世界书';
            
            results.push({
                name: bookName,
                content: '',
                category: '',
                priority: 'middle',
                useEntries: entries.length > 0,
                entries: entries
            });
            return results;
        }
        
        // 格式3: Character Book V2 - entries 是数组
        if (data.entries && Array.isArray(data.entries)) {
            let entryIndex = 0;
            const entries = data.entries.map(entry => ({
                id: Date.now() + (entryIndex++),  // 添加 id
                keys: Array.isArray(entry.keys) ? entry.keys.join(', ') : 
                      (Array.isArray(entry.key) ? entry.key.join(', ') : (entry.keys || entry.key || '')),
                content: entry.content || '',
                enabled: entry.enabled !== false && entry.disable !== true
            })).filter(e => e.keys || e.content);
            
            results.push({
                name: data.name || '导入的世界书',
                content: '',
                category: '',
                priority: 'middle',
                useEntries: entries.length > 0,
                entries: entries
            });
            return results;
        }
        
        // 格式4: 单本世界书对象
        if (data.name || data.content) {
            results.push(this.convertToLocalFormat(data));
            return results;
        }
        
        return results;
    },
    
    // 转换为本地格式
    convertToLocalFormat(book) {
        // 处理条目数据
        let entries = [];
        let useEntries = book.useEntries || false;
        
        if (book.entries && Array.isArray(book.entries) && book.entries.length > 0) {
            let entryIndex = 0;
            entries = book.entries.map(entry => ({
                id: entry.id || (Date.now() + (entryIndex++)),  // 确保有 id
                keys: entry.keys || '',
                content: entry.content || '',
                enabled: entry.enabled !== false  // 默认启用
            })).filter(e => e.keys || e.content);
            useEntries = entries.length > 0;
        }
        
        return {
            name: book.name || '未命名世界书',
            content: book.content || '',
            category: book.category || '',
            priority: book.priority || 'middle',
            useEntries: useEntries,
            entries: entries
        };
    },
    
    // 转换为酒馆格式
    convertToTavernFormat(book) {
        const entries = {};
        
        if (book.useEntries && book.entries && book.entries.length > 0) {
            book.entries.forEach((entry, index) => {
                const keys = (entry.keys || '').split(/[,，]/).map(k => k.trim()).filter(k => k);
                entries[index] = {
                    uid: index,
                    key: keys,
                    keysecondary: [],
                    comment: keys[0] || '',
                    content: entry.content || '',
                    constant: false,
                    selective: true,
                    order: 100,
                    position: 0,
                    disable: false,
                    excludeRecursion: false,
                    probability: 100,
                    depth: 4
                };
            });
        } else if (book.content) {
            // 简单模式：整个内容作为一个条目
            entries[0] = {
                uid: 0,
                key: [book.name || '内容'],
                keysecondary: [],
                comment: book.name || '',
                content: book.content,
                constant: false,
                selective: true,
                order: 100,
                position: 0,
                disable: false,
                excludeRecursion: false,
                probability: 100,
                depth: 4
            };
        }
        
        return {
            name: book.name || '导出的世界书',
            entries: entries
        };
    },
    
    // 导入世界书
    importWorldbook() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.multiple = false;
        
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            // 从文件名提取世界书名称（去掉.json后缀和路径）
            const fileNameWithoutExt = file.name.replace(/\.json$/i, '');
            
            const reader = new FileReader();
            reader.onload = async (event) => {
                try {
                    const importedData = JSON.parse(event.target.result);
                    
                    // 使用新的解析方法，传入文件名作为默认名称
                    const parsedBooks = this.parseImportedData(importedData, fileNameWithoutExt);
                    
                    if (parsedBooks.length === 0) {
                        alert('未找到有效的世界书数据');
                        return;
                    }
                    
                    // 合并导入的世界书（不覆盖现有数据）
                    const currentWorldbooks = await this.getWorldbooks();
                    let importCount = 0;
                    
                    parsedBooks.forEach(book => {
                        // 生成新的ID避免冲突
                        const newBook = {
                            id: Date.now() + importCount,
                            name: book.name,
                            content: book.content,
                            category: book.category,
                            priority: book.priority,
                            useEntries: book.useEntries,
                            entries: book.entries,
                            timestamp: Date.now()
                        };
                        currentWorldbooks.push(newBook);
                        importCount++;
                    });
                    
                    await this.saveWorldbooks(currentWorldbooks);
                    await this.loadWorldbooks();
                    
                    const modeInfo = parsedBooks.some(b => b.useEntries) ? '（含条目模式）' : '';
                    alert(`成功导入 ${importCount} 个世界书${modeInfo}`);
                    
                } catch (error) {
                    alert('导入失败：文件格式不正确');
                    console.error('导入错误:', error);
                }
            };
            reader.readAsText(file);
        };
        
        input.click();
    },
    
    // 显示导出弹窗
    async showExportModal() {
        const modal = document.getElementById('worldbook-export-modal');
        const select = document.getElementById('export-worldbook-select');
        const singleSelectDiv = document.getElementById('export-single-select');
        const formatHint = document.getElementById('export-format-hint');
        
        if (!modal) return;
        
        // 填充世界书选择列表
        const worldbooks = await this.getWorldbooks();
        if (worldbooks.length === 0) {
            alert('暂无世界书可导出');
            return;
        }
        
        select.innerHTML = worldbooks.map(book => 
            `<option value="${book.id}">${this.escapeHtml(book.name) || '未命名世界书'}</option>`
        ).join('');
        
        // 绑定事件
        const scopeRadios = modal.querySelectorAll('input[name="export-scope"]');
        const formatRadios = modal.querySelectorAll('input[name="export-format"]');
        
        scopeRadios.forEach(radio => {
            radio.onchange = () => {
                singleSelectDiv.style.display = radio.value === 'single' ? 'block' : 'none';
            };
        });
        
        formatRadios.forEach(radio => {
            radio.onchange = () => {
                formatHint.textContent = radio.value === 'local' 
                    ? '适用于本系统备份和恢复' 
                    : '适用于大众格式备份';
            };
        });
        
        // 关闭按钮
        const closeBtn = document.getElementById('close-worldbook-export-modal');
        const cancelBtn = document.getElementById('cancel-worldbook-export');
        const confirmBtn = document.getElementById('confirm-worldbook-export');
        
        const closeModal = () => {
            modal.style.display = 'none';
        };
        
        if (closeBtn) closeBtn.onclick = closeModal;
        if (cancelBtn) cancelBtn.onclick = closeModal;
        
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                const scope = modal.querySelector('input[name="export-scope"]:checked').value;
                const format = modal.querySelector('input[name="export-format"]:checked').value;
                const selectedId = Number(select.value);
                
                this.doExport(scope, format, selectedId, worldbooks);
                closeModal();
            };
        }
        
        // 显示弹窗
        modal.style.display = 'flex';
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
    },
    
    // 执行导出
    doExport(scope, format, selectedId, worldbooks) {
        let dataToExport;
        let fileName;
        
        if (scope === 'single') {
            const book = worldbooks.find(b => b.id === selectedId);
            if (!book) {
                alert('未找到选中的世界书');
                return;
            }
            
            if (format === 'tavern') {
                dataToExport = this.convertToTavernFormat(book);
                fileName = `${book.name || 'worldbook'}_tavern.json`;
            } else {
                dataToExport = [book];
                fileName = `${book.name || 'worldbook'}.json`;
            }
        } else {
            if (format === 'tavern') {
                // 导出全部为酒馆格式时，每本单独一个文件不太实际
                // 改为导出为一个包含多个世界书的数组，每项是酒馆格式
                dataToExport = worldbooks.map(book => this.convertToTavernFormat(book));
                fileName = `worldbooks_tavern_${Date.now()}.json`;
            } else {
                dataToExport = worldbooks;
                fileName = `worldbooks_${Date.now()}.json`;
            }
        }
        
        const dataStr = JSON.stringify(dataToExport, null, 2);
        const dataBlob = new Blob([dataStr], { type: 'application/json' });
        
        // 兼容性下载处理
        if (navigator.msSaveBlob) {
            navigator.msSaveBlob(dataBlob, fileName);
            alert('导出成功');
            return;
        }
        
        const link = document.createElement('a');
        const supportsDownload = 'download' in link;
        const url = URL.createObjectURL(dataBlob);
        
        if (supportsDownload) {
            link.href = url;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            alert('导出成功');
        } else {
            // 不支持download的浏览器
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(dataStr).then(() => {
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
    
    // 导出世界书（入口方法）
    async exportWorldbook() {
        await this.showExportModal();
    },

    // 显示创建世界书弹窗
    showCreateModal() {
        // 调试日志已移除
        const modal = document.getElementById('create-worldbook-modal');
        const input = document.getElementById('new-worldbook-name-input');
        const overlay = document.getElementById('create-worldbook-modal-overlay');
        
        // 调试日志已移除
        // 调试日志已移除
        
        if (!modal) {
            console.error('未找到create-worldbook-modal元素');
            alert('错误：创建弹窗元素未找到');
            return;
        }
        
        if (!input) {
            console.error('未找到new-worldbook-name-input元素');
            alert('错误：输入框元素未找到');
            return;
        }
        
        input.value = '';
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        // 调试日志已移除
        
        const closeBtn = document.getElementById('close-create-worldbook-modal');
        const cancelBtn = document.getElementById('cancel-worldbook-create');
        const confirmBtn = document.getElementById('confirm-worldbook-create');
        
        const closeModal = () => {
            modal.style.display = 'none';
        // 调试日志已移除
        };
        
        if (closeBtn) closeBtn.onclick = closeModal;
        if (cancelBtn) cancelBtn.onclick = closeModal;
        if (overlay) overlay.onclick = closeModal;
        
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                const bookName = input.value.trim();
                if (!bookName) {
                    alert('请输入世界书名称');
                    return;
                }
                
        // 调试日志已移除
                closeModal();
                
                // 延迟执行以确保弹窗关闭动画完成
                setTimeout(() => {
        // 调试日志已移除
                    this.openEditor(null, bookName);
                    vibrate();
                }, 100);
            };
        } else {
            console.error('未找到confirm-worldbook-create按钮');
        }
    },
    
    // 加载分类选项
    async loadCategoryOptions() {
        const categorySelect = document.getElementById('worldbook-category');
        if (!categorySelect) return;
        
        const categories = await this.getCategories();
        
        // 清空并重新添加选项
        categorySelect.innerHTML = '<option value="">未分类</option>';
        
        categories.forEach(cat => {
            const option = document.createElement('option');
            option.value = cat;
            option.textContent = cat;
            categorySelect.appendChild(option);
        });
    },
    
    // 显示分类菜单
    async showCategoryMenu() {
        const modal = document.getElementById('worldbook-category-modal');
        const input = document.getElementById('category-name-input');
        const overlay = document.getElementById('category-modal-overlay');
        
        if (!modal || !input) return;
        
        input.value = '';
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
        }
        
        // 加载已有分类列表
        await this.loadCategoryList();
        
        // 绑定关闭按钮
        const closeBtn = document.getElementById('close-category-modal');
        const confirmBtn = document.getElementById('confirm-category-create');
        
        const closeModal = () => {
            modal.style.display = 'none';
        };
        
        if (closeBtn) closeBtn.onclick = closeModal;
        if (overlay) overlay.onclick = closeModal;
        
        if (confirmBtn) {
            confirmBtn.onclick = async () => {
                const categoryName = input.value.trim();
                if (!categoryName) {
                    alert('请输入分类名称');
                    return;
                }
                
                // 获取现有分类
                const categories = await this.getCategories();
                
                // 检查分类是否已存在
                if (categories.includes(categoryName)) {
                    alert('该分类已存在');
                    return;
                }
                
                // 添加新分类
                categories.push(categoryName);
                await this.saveCategories(categories);
                
                // 清空输入框
                input.value = '';
                
                // 刷新分类列表
                await this.loadCategoryList();
                
                // 刷新分类选项（如果编辑器打开着）
                await this.loadCategoryOptions();
                
                vibrate();
            };
        }
    },
    
    // 加载分类列表
    async loadCategoryList() {
        const listContainer = document.getElementById('category-list');
        const sectionContainer = document.getElementById('category-list-section');
        
        if (!listContainer) return;
        
        const categories = await this.getCategories();
        
        if (categories.length === 0) {
            if (sectionContainer) sectionContainer.style.display = 'none';
            return;
        }
        
        if (sectionContainer) sectionContainer.style.display = 'block';
        
        listContainer.innerHTML = categories.map(cat => `
            <div class="category-item">
                <span class="category-name">${cat}</span>
                <button class="category-delete-btn" data-category="${cat}">×</button>
            </div>
        `).join('');
        
        // 绑定删除按钮
        listContainer.querySelectorAll('.category-delete-btn').forEach(btn => {
            btn.onclick = () => {
                const categoryName = btn.getAttribute('data-category');
                this.deleteCategory(categoryName);
            };
        });
    },
    
    // 删除分类
    async deleteCategory(categoryName) {
        if (!confirm(`确定要删除分类 "${categoryName}" 吗？`)) {
            return;
        }
        
        const categories = await this.getCategories();
        const newCategories = categories.filter(cat => cat !== categoryName);
        await this.saveCategories(newCategories);
        
        // 刷新列表
        await this.loadCategoryList();
        
        // 刷新编辑器分类选项
        await this.loadCategoryOptions();
        
        vibrate();
    },
    
    // 获取所有分类
    async getCategories() {
        const categories = await AppDB.worldbookCategories.toArray();
        return categories.map(c => c.name) || [];
    },
    
    // 保存分类
    async saveCategories(categories) {
        await AppDB.worldbookCategories.clear();
        if (categories && categories.length > 0) {
            const categoryRecords = categories.map((name, index) => ({ id: index + 1, name }));
            await AppDB.worldbookCategories.bulkPut(categoryRecords);
        }
    },
    
    // 显示筛选弹窗
    async showFilterModal() {
        const modal = document.getElementById('worldbook-filter-modal');
        if (!modal) return;
        
        modal.style.display = 'flex';
        
        // 强制设置 modal-content 的样式以修复透明度问题
        const modalContent = modal.querySelector('.modal-content');
        if (modalContent) {
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateY(0)';
            // 阻止点击内容区域时冒泡到遮罩层
            modalContent.onclick = (e) => {
                e.stopPropagation();
            };
        }
        
        // 加载筛选选项
        await this.loadFilterOptions();
        
        // 绑定关闭按钮
        const closeBtn = document.getElementById('close-filter-modal');
        if (closeBtn) {
            closeBtn.onclick = () => {
                modal.style.display = 'none';
            };
        }
        
        // 点击遮罩关闭
        modal.onclick = (e) => {
            if (e.target === modal) {
                modal.style.display = 'none';
            }
        };
    },
    
    // 加载筛选选项
    async loadFilterOptions() {
        const listContainer = document.getElementById('filter-options-list');
        if (!listContainer) return;
        
        const categories = await this.getCategories();
        
        // 构建选项列表
        let html = '';
        
        // 全部选项
        html += `
            <div class="filter-option ${this.currentCategoryFilter === null ? 'active' : ''}" data-filter="__all__">
                <span class="filter-option-name">全部</span>
                ${this.currentCategoryFilter === null ? '<span class="filter-check">✓</span>' : ''}
            </div>
        `;
        
        // 未分类选项
        html += `
            <div class="filter-option ${this.currentCategoryFilter === '' ? 'active' : ''}" data-filter="__uncategorized__">
                <span class="filter-option-name">未分类</span>
                ${this.currentCategoryFilter === '' ? '<span class="filter-check">✓</span>' : ''}
            </div>
        `;
        
        // 各分类选项
        categories.forEach(cat => {
            html += `
                <div class="filter-option ${this.currentCategoryFilter === cat ? 'active' : ''}" data-filter="${cat}">
                    <span class="filter-option-name">${cat}</span>
                    ${this.currentCategoryFilter === cat ? '<span class="filter-check">✓</span>' : ''}
                </div>
            `;
        });
        
        listContainer.innerHTML = html;
        
        // 绑定点击事件
        listContainer.querySelectorAll('.filter-option').forEach(option => {
            option.onclick = () => {
                const filter = option.getAttribute('data-filter');
                this.setFilter(filter);
                vibrate();
            };
        });
    },
    
    // 设置筛选条件
    async setFilter(filter) {
        if (filter === '__all__') {
            this.currentCategoryFilter = null;
        } else if (filter === '__uncategorized__') {
            this.currentCategoryFilter = '';
        } else {
            this.currentCategoryFilter = filter;
        }
        
        // 关闭弹窗
        const modal = document.getElementById('worldbook-filter-modal');
        if (modal) modal.style.display = 'none';
        
        // 重新加载世界书列表
        await this.loadWorldbooks();
    },
    
    // 更新筛选按钮状态
    updateFilterButtonState() {
        const filterBtn = document.getElementById('worldbook-filter-btn');
        if (!filterBtn) return;
        
        if (this.currentCategoryFilter !== null) {
            filterBtn.classList.add('filter-active');
        } else {
            filterBtn.classList.remove('filter-active');
        }
    }
};
//
// WorldbookManager 包含以下主要方法：
// - init() - 初始化
// - loadWorldbooks() - 加载世界书列表
// - showCreateModal() - 显示创建世界书弹窗
// - saveWorldbook() - 保存世界书
// - editWorldbook() - 编辑世界书
// - deleteWorldbook() - 删除世界书
// - importFromFile() - 从文件导入
// - exportToFile() - 导出到文件
// - getWorldbookContent() - 获取世界书内容
// - loadPersonaWorldbooks() - 加载人设关联的世界书
// - 等等...


// ===== 导出到window对象 =====
// 将以下Manager对象挂载到window，确保其他模块可以访问
window.MeetManager = MeetManager;
window.WorldbookManager = WorldbookManager;
