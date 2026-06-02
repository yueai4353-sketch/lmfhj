// ===== 关系网管理器 =====
// 管理 AI人设 和 用户 的社交关系网
// 依赖: database.js (AppDB.relationships), meet.js (MeetManager.customPersonas)
// 加载顺序: database.js → meet.js → relationship.js

const RelationshipManager = {

    // ============================
    // ========== CRUD ============
    // ============================

    /**
     * 添加一条关系
     * @param {Object} data - 关系数据
     * @returns {Number|null} 新记录的自增id，失败返回null
     */
    async add(data) {
        // 必填字段校验
        if (!data.ownerType || data.ownerId === undefined || data.ownerId === null) {
            console.error('[RelationshipManager] add: ownerType/ownerId 缺失');
            return null;
        }
        if (!data.targetType) {
            console.error('[RelationshipManager] add: targetType 缺失');
            return null;
        }
        // npc必须有npcProfile.name
        if (data.targetType === 'npc' && (!data.npcProfile || !data.npcProfile.name)) {
            console.error('[RelationshipManager] add: NPC必须有npcProfile.name');
            return null;
        }
        // linked必须有targetId
        if (data.targetType === 'linked' && !data.targetId) {
            console.error('[RelationshipManager] add: linked类型必须有targetId');
            return null;
        }

        const record = {
            ownerType: data.ownerType,                   // 'persona' | 'user' | 'mask'
            ownerId: data.ownerId,                       // persona.id(Number) 或 'self'(String)
            targetType: data.targetType,                 // 'linked' | 'npc'
            targetId: data.targetType === 'linked' ? data.targetId : null,
            relation: data.relation || '',               // 关系标签
            relationCategory: data.relationCategory || 'other',
            description: data.description || '',
            intimacy: Math.max(1, Math.min(10, parseInt(data.intimacy) || 5)),
            sharedEvents: Array.isArray(data.sharedEvents) ? data.sharedEvents.slice(0, 20) : [],
            npcProfile: data.targetType === 'npc' ? (data.npcProfile || null) : null,
            displayName: '',
            displayAvatar: null,
            displayAvatarPath: null,                     // APK模式文件路径
            hasWechat: !!data.hasWechat,                  // 是否互加微信好友
            wechatRemark: data.wechatRemark || '',        // 在TA微信里的备注名
            timestamp: Date.now()
        };

        // 设置 displayName / displayAvatar / displayAvatarPath
        if (record.targetType === 'npc' && record.npcProfile) {
            record.displayName = record.npcProfile.name;
            record.displayAvatar = record.npcProfile.avatar || null;
            record.displayAvatarPath = record.npcProfile.avatarPath || null;
        } else if (record.targetType === 'linked' && record.targetId) {
            // 从人设库读取最新信息
            const persona = await AppDB.personas.get(record.targetId);
            if (persona) {
                record.displayName = persona.wechatName || persona.name;
                record.displayAvatar = persona.avatar || null;
                record.displayAvatarPath = persona.avatarPath || null;
            } else {
                record.displayName = '未知人设';
            }
        }

        const id = await AppDB.relationships.add(record);
        console.log('[RelationshipManager] 添加关系:', record.displayName, '→', record.relation, 'id=', id);
        return id;
    },

    /**
     * 更新一条关系
     * @param {Number} id - 关系记录id（自增主键）
     * @param {Object} changes - 要更新的字段
     */
    async update(id, changes) {
        if (!id) return;

        // intimacy 边界保护
        if (changes.intimacy !== undefined) {
            changes.intimacy = Math.max(1, Math.min(10, parseInt(changes.intimacy) || 5));
        }

        // sharedEvents 上限20条（保留最新的）
        if (changes.sharedEvents && changes.sharedEvents.length > 20) {
            changes.sharedEvents = changes.sharedEvents.slice(-20);
        }

        // 如果更新了 npcProfile，同步 displayName/displayAvatar/displayAvatarPath
        if (changes.npcProfile) {
            changes.displayName = changes.npcProfile.name || changes.displayName;
            changes.displayAvatar = changes.npcProfile.avatar || null;
            changes.displayAvatarPath = changes.npcProfile.avatarPath || null;
        }

        await AppDB.relationships.update(id, changes);
    },

    /**
     * 删除单条关系
     * @param {Number} id - 关系记录id（自增主键）
     */
    async delete(id) {
        if (!id) return;
        await AppDB.relationships.delete(id);
        console.log('[RelationshipManager] 删除关系, id=', id);
    },

    // ============================
    // ========== 查询 ============
    // ============================

    /**
     * 获取某人设/用户的所有关系（正向：我设置的关系）
     * @param {String} ownerType - 'persona' | 'user' | 'mask'
     * @param {Number|String} ownerId - persona.id 或 'self'
     * @returns {Array}
     */
    async getByOwner(ownerType, ownerId) {
        return await AppDB.relationships
            .where('[ownerType+ownerId]')
            .equals([ownerType, ownerId])
            .toArray();
    },

    /**
     * 获取某人设被谁引用了（反向：别人关系网里有我）
     * 注意：只对 linked 类型有效，npc 的 targetId=null 不会被索引到
     * @param {Number} targetId - 人设卡id（persona.id = persona.timestamp）
     * @returns {Array}
     */
    async getByTarget(targetId) {
        return await AppDB.relationships
            .where('[targetType+targetId]')
            .equals(['linked', targetId])
            .toArray();
    },

    /**
     * 获取某人设/用户的完整关系网（正向 + 反向合并）
     * 返回数组中每条带 _direction 临时字段标记方向
     * - 'outgoing' = 我主动设置的关系
     * - 'incoming' = 别人的关系网里有我
     * @param {String} ownerType - 'persona' | 'user' | 'mask'
     * @param {Number|String} ownerId - persona.id 或 'self'
     * @returns {Array}
     */
    async getFullNetwork(ownerType, ownerId) {
        // 正向：我设置的关系
        const outgoing = await this.getByOwner(ownerType, ownerId);
        outgoing.forEach(r => r._direction = 'outgoing');

        // 反向：别人引用了我（仅persona类型且ownerId是数字时有意义）
        let incoming = [];
        if (ownerType === 'persona' && typeof ownerId === 'number') {
            incoming = await this.getByTarget(ownerId);
            incoming.forEach(r => r._direction = 'incoming');
        }
        // 用户(ownerType='user', ownerId='self')不做反向查询
        // 因为其他人设不会把用户作为 linked target（用户不在personas表里）

        return [...outgoing, ...incoming];
    },

    /**
     * 按分类过滤（在已查出的数组上内存过滤）
     * @param {Array} relationships - 关系数组
     * @param {String} category - family|friend|colleague|romantic|rival|other|all
     * @returns {Array}
     */
    filterByCategory(relationships, category) {
        if (!category || category === 'all') return relationships;
        return relationships.filter(r => r.relationCategory === category);
    },

    /**
     * 按分类分组（返回带中文标签的分组对象）
     * @param {Array} relationships - 关系数组
     * @returns {Object} { groups: { family: [...], ... }, categoryLabels: { family: '家人', ... } }
     */
    groupByCategory(relationships) {
        const groups = {
            family: [],
            friend: [],
            colleague: [],
            romantic: [],
            rival: [],
            other: []
        };
        const categoryLabels = {
            family: '家人',
            friend: '朋友',
            colleague: '同事',
            romantic: '情感',
            rival: '对手',
            other: '其他'
        };

        for (const r of relationships) {
            const cat = r.relationCategory || 'other';
            if (groups[cat]) {
                groups[cat].push(r);
            } else {
                groups.other.push(r);
            }
        }

        return { groups, categoryLabels };
    },

    // ============================
    // ====== 显示缓存刷新 ========
    // ============================

    /**
     * 刷新单条 linked 类型记录的 displayName/displayAvatar/displayAvatarPath
     * 从 AppDB.personas 读取最新数据并写回
     * @param {Object} relationship - 关系记录对象
     * @returns {Boolean} 是否有更新
     */
    async refreshLinkedCache(relationship) {
        if (relationship.targetType !== 'linked' || !relationship.targetId) return false;

        const persona = await AppDB.personas.get(relationship.targetId);
        if (!persona) return false;

        const newName = persona.wechatName || persona.name;
        const newAvatar = persona.avatar || null;
        const newAvatarPath = persona.avatarPath || null;

        // 对比是否变化，避免无意义写入
        if (relationship.displayName === newName &&
            relationship.displayAvatar === newAvatar &&
            relationship.displayAvatarPath === newAvatarPath) {
            return false;
        }

        await AppDB.relationships.update(relationship.id, {
            displayName: newName,
            displayAvatar: newAvatar,
            displayAvatarPath: newAvatarPath
        });

        // 同步更新内存中的对象
        relationship.displayName = newName;
        relationship.displayAvatar = newAvatar;
        relationship.displayAvatarPath = newAvatarPath;
        return true;
    },

    /**
     * 批量刷新某人设/用户的所有 linked 关系的显示缓存
     * @param {String} ownerType - 'persona' | 'user' | 'mask'
     * @param {Number|String} ownerId - persona.id 或 'self'
     */
    async refreshAllLinkedCaches(ownerType, ownerId) {
        const relationships = await this.getByOwner(ownerType, ownerId);
        for (const r of relationships) {
            if (r.targetType === 'linked') {
                await this.refreshLinkedCache(r);
            }
        }
    },

    // ============================
    // ======= 共同事件管理 ========
    // ============================

    /**
     * 添加共同事件（上限20条，满时删除最旧的）
     * @param {Number} relationshipId - 关系记录id
     * @param {String} date - 日期字符串，如 '2024-08'
     * @param {String} event - 事件描述，如 '一起去三亚旅行'
     */
    async addSharedEvent(relationshipId, date, event) {
        const record = await AppDB.relationships.get(relationshipId);
        if (!record) return;

        const events = record.sharedEvents || [];
        events.push({ date, event });

        // 超过20条，删除最旧的（数组头部）
        while (events.length > 20) {
            events.shift();
        }

        await AppDB.relationships.update(relationshipId, { sharedEvents: events });
    },

    /**
     * 删除共同事件
     * @param {Number} relationshipId - 关系记录id
     * @param {Number} eventIndex - 事件在sharedEvents数组中的索引
     */
    async removeSharedEvent(relationshipId, eventIndex) {
        const record = await AppDB.relationships.get(relationshipId);
        if (!record || !record.sharedEvents) return;

        if (eventIndex >= 0 && eventIndex < record.sharedEvents.length) {
            record.sharedEvents.splice(eventIndex, 1);
            await AppDB.relationships.update(relationshipId, {
                sharedEvents: record.sharedEvents
            });
        }
    },

    // ============================
    // ======= 级联操作 ===========
    // ============================

    /**
     * 人设卡删除时的级联处理
     * 必须在 MeetManager 删除人设卡之前调用（persona对象需完整可用）
     *
     * 处理逻辑：
     * 1. 作为 owner 的记录 → 全部删除（这个人设的关系网没了）
     * 2. 作为 target 的记录 → 转为 NPC 快照（别人的关系网不能断裂）
     *
     * @param {Object} persona - 被删除的人设卡对象（需包含 id, name, avatar 等字段）
     */
    async onPersonaDeleted(persona) {
        if (!persona || !persona.id) return;
        const personaId = persona.id;

        // 1. 删除作为 owner 的所有关系记录（persona类型）
        const ownedRelationships = await this.getByOwner('persona', personaId);
        for (const r of ownedRelationships) {
            await AppDB.relationships.delete(r.id);
        }
        if (ownedRelationships.length > 0) {
            console.log(`[RelationshipManager] 删除人设 ${persona.name} 的关系网: ${ownedRelationships.length}条`);
        }

        // 1b. 删除面具身份(mask)的所有关系记录
        const maskRelationships = await this.getByOwner('mask', personaId);
        for (const r of maskRelationships) {
            await AppDB.relationships.delete(r.id);
        }
        if (maskRelationships.length > 0) {
            console.log(`[RelationshipManager] 删除面具关系网: ${maskRelationships.length}条`);
        }

        // 2. 将作为 target 的记录转为 NPC 快照
        const targetedRelationships = await this.getByTarget(personaId);
        for (const r of targetedRelationships) {
            // 构建 NPC 快照：从人设卡拷贝关键字段
            const snapshot = {
                name: persona.wechatName || persona.name,
                avatar: persona.avatar || null,
                avatarPath: persona.avatarPath || null,  // APK模式文件路径
                mode: persona.mode || 'simple',
                bio: persona.bio || '',
                gender: persona.gender || '',
                age: persona.age || '',
                birthday: persona.birthday || '',
                identity: persona.identity || '',
                personality: persona.personality || '',
                appearance: persona.appearance || '',
                communication_style: persona.communication_style || '',
                lifestyle: persona.lifestyle || '',
                background: persona.background || '',
                wechatId: persona.wechatId || '',
                wechatName: persona.wechatName || ''
            };

            await AppDB.relationships.update(r.id, {
                targetType: 'npc',
                targetId: null,
                npcProfile: snapshot,
                displayName: snapshot.name,
                displayAvatar: snapshot.avatar,
                displayAvatarPath: snapshot.avatarPath
            });
        }

        if (targetedRelationships.length > 0) {
            console.log(`[RelationshipManager] 将 ${targetedRelationships.length} 条引用转为NPC快照`);
        }
    },

    // ============================
    // ==== 聊天上下文（Step 8） ====
    // ============================

    /**
     * 格式化关系数组为 AI prompt 文本（含完整人设注入）
     * @param {Array} relationships - 关系记录数组
     * @param {Object} options - { maxCount, minIntimacy }
     * @returns {String} 格式化文本，空字符串表示无数据
     */
    async formatRelationshipsForChat(relationships, options = {}) {
        const maxCount = options.maxCount || 50;
        const minIntimacy = options.minIntimacy || 1;

        let filtered = relationships.filter(r => r.intimacy >= minIntimacy);
        filtered.sort((a, b) => b.intimacy - a.intimacy);
        filtered = filtered.slice(0, maxCount);

        if (filtered.length === 0) return '';

        const lines = [];
        for (const r of filtered) {
            let name = r.displayName;
            const rel = r.relation || r.relationCategory || '认识的人';
            const intimacyStr = `亲密度${r.intimacy}/10`;
            const desc = r.description ? `，${r.description}` : '';
            const events = (r.sharedEvents || []).slice(-3);
            const eventsStr = events.length > 0
                ? '，你们曾' + events.map(e => e.event).join('、')
                : '';
            const wechatTag = r.hasWechat ? '，互加了微信' : '，没有互加微信';

            // 获取完整人设信息
            let profileStr = '';
            let wechatInfoStr = '';

            if (r.targetType === 'npc' && r.npcProfile) {
                // 纯NPC：直接从 npcProfile 读取
                // NPC创建时 mode 硬编码为 'simple' 但字段可能全填了，不依赖 mode
                const p = r.npcProfile;
                const hasDetailFields = p.gender || p.age || p.personality || p.appearance || p.background;

                if (hasDetailFields) {
                    const parts = [];
                    if (p.gender) parts.push(`性别：${p.gender}`);
                    if (p.age) parts.push(`年龄：${p.age}`);
                    if (p.birthday) parts.push(`生日：${p.birthday}`);
                    if (p.identity) parts.push(`身份：${p.identity}`);
                    if (p.personality) parts.push(`性格：${p.personality}`);
                    if (p.appearance) parts.push(`外观：${p.appearance}`);
                    if (p.communication_style) parts.push(`沟通风格：${p.communication_style}`);
                    if (p.lifestyle) parts.push(`生活习惯：${p.lifestyle}`);
                    if (p.background) parts.push(`成长经历：${p.background}`);
                    if (p.bio) parts.push(`描述：${p.bio}`);
                    if (parts.length > 0) profileStr = `\n  [${name}的人设] ${parts.join('｜')}`;
                } else if (p.bio) {
                    profileStr = `\n  [${name}的人设] ${p.bio}`;
                }
                // 级联快照可能带微信信息
                if (p.wechatName || p.wechatId) {
                    const wParts = [];
                    if (p.wechatName) wParts.push(`微信昵称：${p.wechatName}`);
                    if (p.wechatId) wParts.push(`微信号：${p.wechatId}`);
                    wechatInfoStr = `\n  [微信信息] ${wParts.join('｜')}`;
                }
            } else if (r.targetType === 'linked' && r.targetId) {
                // 链接人设卡：从 AppDB.personas 读取完整最新人设
                try {
                    const persona = await AppDB.personas.get(r.targetId);
                    if (persona) {
                        if (persona.name) name = persona.name;
                        if (persona.mode === 'detailed') {
                            const parts = [];
                            if (persona.gender) parts.push(`性别：${persona.gender}`);
                            if (persona.age) parts.push(`年龄：${persona.age}`);
                            if (persona.birthday) parts.push(`生日：${persona.birthday}`);
                            if (persona.identity) parts.push(`身份：${persona.identity}`);
                            if (persona.personality) parts.push(`性格：${persona.personality}`);
                            if (persona.appearance) parts.push(`外观：${persona.appearance}`);
                            if (persona.communication_style) parts.push(`沟通风格：${persona.communication_style}`);
                            if (persona.lifestyle) parts.push(`生活习惯：${persona.lifestyle}`);
                            if (persona.background) parts.push(`成长经历：${persona.background}`);
                            if (persona.relationship) parts.push(`关系背景：${persona.relationship}`);
                            if (persona.nsfw_info) parts.push(`NSFW：${persona.nsfw_info}`);
                            if (parts.length > 0) profileStr = `\n  [${name}的人设] ${parts.join('｜')}`;
                        } else {
                            const simpleParts = [];
                            if (persona.bio) simpleParts.push(persona.bio);
                            if (simpleParts.length > 0) profileStr = `\n  [${name}的人设] ${simpleParts.join('｜')}`;
                        }
                        // 微信外壳信息
                        const wParts = [];
                        if (persona.wechatName) wParts.push(`微信昵称：${persona.wechatName}`);
                        if (persona.wechatId) wParts.push(`微信号：${persona.wechatId}`);
                        if (persona.signature) wParts.push(`个性签名：${persona.signature}`);
                        if (wParts.length > 0) wechatInfoStr = `\n  [微信信息] ${wParts.join('｜')}`;
                    }
                } catch (e) {
                    // 读取失败静默处理
                }
            }

            lines.push(`- ${name}（${rel}，${intimacyStr}）${wechatTag}${desc}${eventsStr}${profileStr}${wechatInfoStr}`);
        }

        return lines.join('\n');
    },

    /**
     * 获取格式化的关系网文本，供 AI prompt 注入（查询+格式化）
     * @param {String} ownerType - 'persona' | 'user' | 'mask'
     * @param {Number|String} ownerId - persona.id 或 'self'
     * @param {Object} options - { maxCount, minIntimacy }
     * @returns {String} 格式化文本，空字符串表示无关系网数据
     */
    async getRelationshipsForChat(ownerType, ownerId, options = {}) {
        const relationships = await this.getByOwner(ownerType, ownerId);
        return this.formatRelationshipsForChat(relationships, options);
    },

    /**
     * 获取某个人设的微信好友列表（关系网中 hasWechat=true 的关联人设）
     * 用于朋友圈互动候选人筛选
     * @param {Number} personaId - persona.id
     * @returns {Array<Number>} 微信好友的 persona.id 数组
     */
    async getWechatFriends(personaId) {
        try {
            const network = await this.getFullNetwork('persona', personaId);
            const wechatFriendIds = [];
            for (const rel of network) {
                if (!rel.hasWechat) continue;
                if (rel._direction === 'outgoing') {
                    // 出方向：targetType='linked' 且 targetId 是 persona.id
                    if (rel.targetType === 'linked' && typeof rel.targetId === 'number') {
                        wechatFriendIds.push(rel.targetId);
                    }
                } else if (rel._direction === 'incoming') {
                    // 入方向：ownerType 必须是 'persona'（排除 user/mask）
                    if (rel.ownerType !== 'persona') continue;
                    if (typeof rel.ownerId === 'number') {
                        wechatFriendIds.push(rel.ownerId);
                    }
                }
            }
            // 去重
            return [...new Set(wechatFriendIds)];
        } catch (error) {
            console.error('获取微信好友列表失败:', error);
            return [];
        }
    },

    // ============================
    // ======== UI 渲染 ===========
    // ============================

    // 当前查看的关系网 owner 信息
    _currentOwner: null,
    // 当前激活的分类 tab
    _currentCategory: 'all',
    // 缓存当前列表数据（避免重复查询）
    _currentList: [],

    /**
     * 打开关系网列表页
     * @param {String} ownerType - 'persona' | 'user' | 'mask'
     * @param {Number|String} ownerId - persona.id 或 'self'
     * @param {String} ownerName - 用于标题显示（可选）
     */
    async openRelationshipList(ownerType, ownerId, ownerName) {
        this._currentOwner = { ownerType, ownerId };
        this._currentCategory = 'all';

        // 更新标题
        const page = document.getElementById('relationship-list');
        if (page) {
            const title = page.querySelector('.header-title');
            if (title) title.textContent = ownerName ? `${ownerName}的关系网` : '关系网';
        }

        // 重置 tabs
        const tabs = document.querySelectorAll('#rel-category-tabs .rel-tab-item');
        tabs.forEach(t => t.classList.toggle('active', t.dataset.category === 'all'));

        // 页面切换动画（从右滑入）
        const currentPage = document.querySelector('.page.active');
        const relPage = document.getElementById('relationship-list');
        if (currentPage && relPage) {
            currentPage.classList.remove('active', 'slide-in');
            currentPage.classList.add('slide-out');
            relPage.classList.add('slide-from-right');
            setTimeout(() => {
                relPage.classList.remove('slide-from-right');
                relPage.classList.add('slide-in', 'active');
            }, 10);
        }
        NavigationManager.push('relationship-list');

        // 加载数据并渲染
        await this.loadAndRenderList();
        vibrate();
    },

    /**
     * 加载当前 owner 的关系列表并渲染
     */
    async loadAndRenderList() {
        if (!this._currentOwner) return;
        const { ownerType, ownerId } = this._currentOwner;

        // 刷新 linked 类型的显示缓存
        await this.refreshAllLinkedCaches(ownerType, ownerId);

        // 查询所有关系
        this._currentList = await this.getByOwner(ownerType, ownerId);

        // 按亲密度排序（高→低）
        this._currentList.sort((a, b) => b.intimacy - a.intimacy);

        this.renderCards();
    },

    /**
     * 渲染关系卡片列表（根据当前分类过滤）
     */
    renderCards() {
        const container = document.getElementById('rel-cards-container');
        if (!container) return;

        // 按分类过滤
        const filtered = this.filterByCategory(this._currentList, this._currentCategory);

        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="rel-empty-state">
                    <div class="rel-empty-text">${this._currentCategory === 'all' ? '暂无关系' : '该分类下暂无关系'}</div>
                    <div class="rel-empty-hint">点击右上角 + 添加关系</div>
                </div>
            `;
            return;
        }

        container.innerHTML = filtered.map(r => this._buildCardHTML(r)).join('');

        // 绑定卡片点击事件
        container.querySelectorAll('.rel-card').forEach(card => {
            const relId = parseInt(card.dataset.relId);
            card.addEventListener('click', () => {
                vibrate();
                this.openRelationshipEdit('edit', { relationshipId: relId });
            });

            // 长按删除
            let pressTimer = null;
            card.addEventListener('touchstart', (e) => {
                pressTimer = setTimeout(() => {
                    vibrate();
                    this._confirmDelete(relId);
                }, 600);
            }, { passive: true });
            card.addEventListener('touchend', () => clearTimeout(pressTimer));
            card.addEventListener('touchmove', () => clearTimeout(pressTimer));

            // 桌面端右键
            card.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                vibrate();
                this._confirmDelete(relId);
            });
        });
    },

    /**
     * 构建单张卡片 HTML
     * @param {Object} r - 关系记录对象
     * @returns {String} HTML
     */
    _buildCardHTML(r) {
        // 头像
        let avatarInner = '';
        const avatarSrc = r.displayAvatarPath || r.displayAvatar;
        if (avatarSrc) {
            avatarInner = `<img src="${avatarSrc}" alt="" onerror="this.parentElement.innerHTML='${(r.displayName || '?')[0]}'">`;
        } else {
            avatarInner = (r.displayName || '?')[0];
        }

        // 亲密度等级 CSS 类
        let intimacyClass = 'level-low';
        if (r.intimacy >= 8) intimacyClass = 'level-max';
        else if (r.intimacy >= 5) intimacyClass = 'level-high';
        else if (r.intimacy >= 3) intimacyClass = 'level-mid';

        // 关系标签
        const relationText = r.relation || this._getCategoryLabel(r.relationCategory) || '关系';

        // 类型标识
        const typeBadge = r.targetType === 'npc' ? 'NPC' : '人设';

        // 微信好友标识
        const wechatBadge = r.hasWechat ? '<div class="rel-card-wechat-badge">微信</div>' : '';

        // 描述
        const descText = r.description || '';

        return `
            <div class="rel-card" data-rel-id="${r.id}">
                <div class="rel-card-avatar">${avatarInner}</div>
                <div class="rel-card-info">
                    <div class="rel-card-name">${r.displayName || '未知'}</div>
                    <div class="rel-card-relation">${relationText}</div>
                    ${descText ? `<div class="rel-card-desc">${descText}</div>` : ''}
                </div>
                <div class="rel-card-right">
                    <div class="rel-card-intimacy ${intimacyClass}">${r.intimacy}</div>
                    <div class="rel-card-type-badge">${typeBadge}</div>
                    ${wechatBadge}
                </div>
            </div>
        `;
    },

    /**
     * 获取分类中文标签
     */
    _getCategoryLabel(category) {
        const map = {
            family: '家人', friend: '朋友', colleague: '同事',
            romantic: '情感', rival: '对手', other: '其他'
        };
        return map[category] || '其他';
    },

    /**
     * 确认删除关系
     */
    _confirmDelete(relId) {
        const record = this._currentList.find(r => r.id === relId);
        if (!record) return;

        const name = record.displayName || '该关系';
        const extraMsg = record.targetType === 'npc' ? '\n（将同时删除NPC数据）' : '';

        if (confirm(`确定删除与「${name}」的关系吗？${extraMsg}`)) {
            this.delete(relId).then(() => {
                this.loadAndRenderList();
            });
        }
    },

    // ============================
    // ======= 弹窗交互 ===========
    // ============================

    /**
     * 显示「添加关系类型」选择弹窗
     */
    _showTypeModal() {
        const modal = document.getElementById('rel-type-modal');
        if (modal) modal.style.display = 'flex';
    },

    /**
     * 隐藏「添加关系类型」选择弹窗
     */
    _hideTypeModal() {
        const modal = document.getElementById('rel-type-modal');
        if (modal) modal.style.display = 'none';
    },

    /**
     * 显示人设选择器弹窗（绑定已有人设时）
     */
    async _showPersonaPicker() {
        this._hideTypeModal();
        const modal = document.getElementById('rel-picker-modal');
        const list = document.getElementById('rel-picker-list');
        if (!modal || !list) return;

        // 获取所有自定义人设
        let personas = [];
        if (typeof MeetManager !== 'undefined' && MeetManager.customPersonas) {
            personas = MeetManager.customPersonas;
        }

        if (personas.length === 0) {
            list.innerHTML = '<div style="padding:30px;text-align:center;color:#999;">暂无可选的人设卡</div>';
            modal.style.display = 'flex';
            return;
        }

        // 获取已绑定的人设ID列表（避免重复绑定）
        const existingIds = this._currentList
            .filter(r => r.targetType === 'linked' && r.targetId)
            .map(r => r.targetId);

        // 排除当前 owner 自身（如果 owner 是 persona）
        const ownerPersonaId = this._currentOwner?.ownerType === 'persona' ? this._currentOwner.ownerId : null;

        list.innerHTML = personas.map(p => {
            const isOwner = p.id === ownerPersonaId;
            const isExisting = existingIds.includes(p.id);
            const disabled = isOwner || isExisting;
            const hint = isOwner ? '（不能绑定自己）' : isExisting ? '（已绑定）' : '';

            const avatarSrc = p.avatarPath || p.avatar;
            let avatarHTML = '';
            if (avatarSrc) {
                avatarHTML = `<img src="${avatarSrc}" alt="">`;
            } else {
                avatarHTML = (p.wechatName || p.name || '?')[0];
            }

            return `
                <div class="rel-picker-item ${disabled ? 'disabled' : ''}" data-persona-id="${p.id}">
                    <div class="rel-picker-avatar">${avatarHTML}</div>
                    <div>
                        <div class="rel-picker-name">${p.wechatName || p.name}${hint}</div>
                        <div class="rel-picker-hint">${p.wechatId || '未设置微信号'}</div>
                    </div>
                </div>
            `;
        }).join('');

        modal.style.display = 'flex';

        // 绑定点击
        list.querySelectorAll('.rel-picker-item:not(.disabled)').forEach(item => {
            item.addEventListener('click', () => {
                const personaId = parseInt(item.dataset.personaId);
                vibrate();
                this._hidePersonaPicker();
                this.openRelationshipEdit('new-linked', { targetId: personaId });
            });
        });
    },

    /**
     * 隐藏人设选择器弹窗
     */
    _hidePersonaPicker() {
        const modal = document.getElementById('rel-picker-modal');
        if (modal) modal.style.display = 'none';
    },

    // ============================
    // ======= 编辑页 =============
    // ============================

    _editingMode: null,        // 'new-linked' | 'new-npc' | 'edit'
    _editingRelId: null,       // edit 模式下的关系记录 id
    _editingTargetId: null,    // new-linked 模式下的目标人设 id
    _editNpcAvatar: null,      // NPC 头像 base64
    _editNpcAvatarPath: null,  // NPC 头像文件路径 (APK)
    _editSharedEvents: [],     // 编辑中的共同事件（内存副本）

    /**
     * 打开关系编辑页
     * @param {String} mode - 'new-linked' | 'new-npc' | 'edit'
     * @param {Object} data - 上下文数据
     */
    async openRelationshipEdit(mode, data) {
        this._editingMode = mode;
        this._editingRelId = null;
        this._editingTargetId = null;
        this._clearEditForm();

        const page = document.getElementById('relationship-edit');
        const title = page ? page.querySelector('.header-title') : null;
        const npcSection = document.getElementById('rel-edit-npc-section');
        const targetCard = document.getElementById('rel-edit-target-card');
        const dangerZone = document.getElementById('rel-edit-danger-zone');

        if (mode === 'edit') {
            if (title) title.textContent = '编辑关系';
            if (dangerZone) dangerZone.style.display = '';
            this._editingRelId = data.relationshipId;
            const record = await AppDB.relationships.get(data.relationshipId);
            if (!record) { alert('关系记录不存在'); return; }
            if (npcSection) npcSection.style.display = record.targetType === 'npc' ? '' : 'none';
            if (targetCard) targetCard.style.display = 'flex';
            this._showTargetCard(record);
            this._fillEditForm(record);
        } else if (mode === 'new-linked') {
            if (title) title.textContent = '添加关系';
            if (dangerZone) dangerZone.style.display = 'none';
            if (npcSection) npcSection.style.display = 'none';
            this._editingTargetId = data.targetId;
            const persona = await AppDB.personas.get(data.targetId);
            if (persona) {
                if (targetCard) targetCard.style.display = 'flex';
                this._showTargetCardFromPersona(persona);
            }
        } else if (mode === 'new-npc') {
            if (title) title.textContent = '添加NPC关系';
            if (dangerZone) dangerZone.style.display = 'none';
            if (npcSection) npcSection.style.display = '';
            if (targetCard) targetCard.style.display = 'none';
        }

        // 页面切换动画
        const currentPage = document.querySelector('.page.active');
        const editPage = document.getElementById('relationship-edit');
        if (currentPage && editPage) {
            currentPage.classList.remove('active', 'slide-in');
            currentPage.classList.add('slide-out');
            editPage.classList.add('slide-from-right');
            setTimeout(() => {
                editPage.classList.remove('slide-from-right');
                editPage.classList.add('slide-in', 'active');
            }, 10);
        }
        NavigationManager.push('relationship-edit');
    },

    _showTargetCard(record) {
        const avatarEl = document.getElementById('rel-edit-target-avatar');
        const nameEl = document.getElementById('rel-edit-target-name');
        const typeEl = document.getElementById('rel-edit-target-type');
        if (nameEl) nameEl.textContent = record.displayName || '未知';
        if (typeEl) typeEl.textContent = record.targetType === 'npc' ? 'NPC' : '关联人设';
        if (avatarEl) {
            const src = record.displayAvatarPath || record.displayAvatar;
            if (src) { avatarEl.innerHTML = `<img src="${src}" alt="">`; }
            else { avatarEl.textContent = (record.displayName || '?')[0]; }
        }
    },

    _showTargetCardFromPersona(persona) {
        const avatarEl = document.getElementById('rel-edit-target-avatar');
        const nameEl = document.getElementById('rel-edit-target-name');
        const typeEl = document.getElementById('rel-edit-target-type');
        const displayName = persona.wechatName || persona.name;
        if (nameEl) nameEl.textContent = displayName;
        if (typeEl) typeEl.textContent = '关联人设';
        if (avatarEl) {
            const src = persona.avatarPath || persona.avatar;
            if (src) { avatarEl.innerHTML = `<img src="${src}" alt="">`; }
            else { avatarEl.textContent = (displayName || '?')[0]; }
        }
    },

    _fillEditForm(record) {
        const relationInput = document.getElementById('rel-edit-relation');
        const descInput = document.getElementById('rel-edit-description');
        const slider = document.getElementById('rel-edit-intimacy');
        if (relationInput) relationInput.value = record.relation || '';
        if (descInput) descInput.value = record.description || '';
        if (slider) {
            slider.value = record.intimacy || 5;
            this._updateIntimacyDisplay(record.intimacy || 5);
        }
        // 分类
        const cat = record.relationCategory || 'other';
        document.querySelectorAll('#rel-edit-category-selector .rel-edit-cat-pill').forEach(p => {
            p.classList.toggle('active', p.dataset.cat === cat);
        });
        // NPC资料
        if (record.targetType === 'npc' && record.npcProfile) {
            const np = record.npcProfile;
            this._setVal('rel-edit-npc-name', np.name);
            this._setVal('rel-edit-npc-wechatName', np.wechatName);
            this._setVal('rel-edit-npc-wechatId', np.wechatId);
            this._setVal('rel-edit-npc-signature', np.signature);
            this._setVal('rel-edit-npc-region', np.region);
            this._setVal('rel-edit-npc-bio', np.bio);
            this._setVal('rel-edit-npc-gender', np.gender);
            this._setVal('rel-edit-npc-age', np.age);
            this._setVal('rel-edit-npc-birthday', np.birthday);
            this._setVal('rel-edit-npc-identity', np.identity);
            this._setVal('rel-edit-npc-personality', np.personality);
            this._setVal('rel-edit-npc-appearance', np.appearance);
            this._setVal('rel-edit-npc-communication', np.communication_style);
            this._setVal('rel-edit-npc-lifestyle', np.lifestyle);
            this._setVal('rel-edit-npc-background', np.background);
            // 详细模式开关
            const detailedToggle = document.getElementById('rel-edit-npc-detailed-toggle');
            const simpleSection = document.getElementById('rel-edit-npc-simple-section');
            const detailedSection = document.getElementById('rel-edit-npc-detailed-section');
            if (detailedToggle) {
                const isDetailed = np.mode === 'detailed' || !!(np.gender || np.age || np.personality || np.appearance || np.background);
                detailedToggle.checked = isDetailed;
                if (simpleSection) simpleSection.style.display = isDetailed ? 'none' : '';
                if (detailedSection) detailedSection.style.display = isDetailed ? '' : 'none';
            }
            this._editNpcAvatar = np.avatar || null;
            this._editNpcAvatarPath = np.avatarPath || null;
            const preview = document.getElementById('rel-edit-npc-avatar-preview');
            if (preview) {
                const src = np.avatarPath || np.avatar;
                if (src) {
                    preview.innerHTML = `<img src="${src}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;">`;
                }
            }
        }
        // 互加微信开关 + 备注名
        const wechatToggle = document.getElementById('rel-edit-has-wechat');
        if (wechatToggle) wechatToggle.checked = !!record.hasWechat;
        this._setVal('rel-edit-wechat-remark', record.wechatRemark);
        const remarkSection = document.getElementById('rel-edit-wechat-remark-section');
        if (remarkSection) remarkSection.style.display = record.hasWechat ? '' : 'none';

        // 共同事件
        this._editSharedEvents = (record.sharedEvents || []).map(e => ({ ...e }));
        this._renderEditSharedEvents();
    },

    _setVal(id, val) {
        const el = document.getElementById(id);
        if (el) el.value = val || '';
    },

    _getVal(id) {
        const el = document.getElementById(id);
        return el ? el.value.trim() : '';
    },

    _clearEditForm() {
        this._editNpcAvatar = null;
        this._editNpcAvatarPath = null;
        this._editSharedEvents = [];
        this._setVal('rel-edit-relation', '');
        this._setVal('rel-edit-description', '');
        const slider = document.getElementById('rel-edit-intimacy');
        if (slider) slider.value = 5;
        this._updateIntimacyDisplay(5);
        document.querySelectorAll('#rel-edit-category-selector .rel-edit-cat-pill').forEach(p => {
            p.classList.toggle('active', p.dataset.cat === 'other');
        });
        ['rel-edit-npc-name', 'rel-edit-npc-wechatName', 'rel-edit-npc-wechatId',
         'rel-edit-npc-signature', 'rel-edit-npc-region',
         'rel-edit-npc-bio', 'rel-edit-npc-gender', 'rel-edit-npc-age',
         'rel-edit-npc-birthday', 'rel-edit-npc-identity', 'rel-edit-npc-personality',
         'rel-edit-npc-appearance', 'rel-edit-npc-communication', 'rel-edit-npc-lifestyle',
         'rel-edit-npc-background'].forEach(id => this._setVal(id, ''));
        const preview = document.getElementById('rel-edit-npc-avatar-preview');
        if (preview) {
            preview.innerHTML = '<svg width="60" height="60" viewBox="0 0 60 60" fill="none"><rect width="60" height="60" rx="8" fill="#E5E5E5"/><path d="M30 28C33.3137 28 36 25.3137 36 22C36 18.6863 33.3137 16 30 16C26.6863 16 24 18.6863 24 22C24 25.3137 26.6863 28 30 28Z" fill="#999"/><path d="M42 44C42 37.3726 36.6274 32 30 32C23.3726 32 18 37.3726 18 44" stroke="#999" stroke-width="3" stroke-linecap="round"/></svg>';
        }
        const eventsList = document.getElementById('rel-edit-events-list');
        if (eventsList) eventsList.innerHTML = '';
        // 重置详细人设开关
        const detailedToggle = document.getElementById('rel-edit-npc-detailed-toggle');
        const simpleSection = document.getElementById('rel-edit-npc-simple-section');
        const detailedSection = document.getElementById('rel-edit-npc-detailed-section');
        if (detailedToggle) detailedToggle.checked = false;
        if (simpleSection) simpleSection.style.display = '';
        if (detailedSection) detailedSection.style.display = 'none';
        // 重置互加微信
        const wechatToggle = document.getElementById('rel-edit-has-wechat');
        if (wechatToggle) wechatToggle.checked = false;
        this._setVal('rel-edit-wechat-remark', '');
        const remarkSection = document.getElementById('rel-edit-wechat-remark-section');
        if (remarkSection) remarkSection.style.display = 'none';
    },

    _collectEditFormData() {
        let cat = 'other';
        const activePill = document.querySelector('#rel-edit-category-selector .rel-edit-cat-pill.active');
        if (activePill) cat = activePill.dataset.cat;
        const data = {
            relation: this._getVal('rel-edit-relation'),
            relationCategory: cat,
            description: this._getVal('rel-edit-description'),
            intimacy: parseInt(document.getElementById('rel-edit-intimacy')?.value) || 5,
            sharedEvents: this._editSharedEvents.slice(),
            hasWechat: document.getElementById('rel-edit-has-wechat')?.checked || false,
            wechatRemark: this._getVal('rel-edit-wechat-remark')
        };
        // NPC 模式收集 npcProfile
        const npcSection = document.getElementById('rel-edit-npc-section');
        if (npcSection && npcSection.style.display !== 'none') {
            data.npcProfile = {
                name: this._getVal('rel-edit-npc-name'),
                wechatName: this._getVal('rel-edit-npc-wechatName'),
                wechatId: this._getVal('rel-edit-npc-wechatId'),
                signature: this._getVal('rel-edit-npc-signature'),
                region: this._getVal('rel-edit-npc-region'),
                bio: this._getVal('rel-edit-npc-bio'),
                gender: this._getVal('rel-edit-npc-gender'),
                age: this._getVal('rel-edit-npc-age'),
                birthday: this._getVal('rel-edit-npc-birthday'),
                identity: this._getVal('rel-edit-npc-identity'),
                personality: this._getVal('rel-edit-npc-personality'),
                appearance: this._getVal('rel-edit-npc-appearance'),
                communication_style: this._getVal('rel-edit-npc-communication'),
                lifestyle: this._getVal('rel-edit-npc-lifestyle'),
                background: this._getVal('rel-edit-npc-background'),
                avatar: this._editNpcAvatar,
                avatarPath: this._editNpcAvatarPath,
                mode: (this._getVal('rel-edit-npc-gender') || this._getVal('rel-edit-npc-age') || 
                       this._getVal('rel-edit-npc-personality') || this._getVal('rel-edit-npc-appearance') || 
                       this._getVal('rel-edit-npc-background')) ? 'detailed' : 'simple'
            };
        }
        return data;
    },

    async _saveRelationship() {
        const formData = this._collectEditFormData();
        // NPC 姓名校验
        if (formData.npcProfile && !formData.npcProfile.name) {
            alert('请填写NPC姓名');
            return;
        }
        try {
            if (this._editingMode === 'edit') {
                await this.update(this._editingRelId, formData);
            } else if (this._editingMode === 'new-linked') {
                await this.add({
                    ownerType: this._currentOwner.ownerType,
                    ownerId: this._currentOwner.ownerId,
                    targetType: 'linked',
                    targetId: this._editingTargetId,
                    ...formData
                });
            } else if (this._editingMode === 'new-npc') {
                await this.add({
                    ownerType: this._currentOwner.ownerType,
                    ownerId: this._currentOwner.ownerId,
                    targetType: 'npc',
                    ...formData
                });
            }
        } catch (err) {
            console.error('[RelationshipManager] 保存失败:', err);
            alert('保存失败: ' + err.message);
            return;
        }
        this._returnToListFromEdit();
        await this.loadAndRenderList();
    },

    _returnToListFromEdit() {
        const editPage = document.getElementById('relationship-edit');
        const listPage = document.getElementById('relationship-list');
        if (editPage && listPage) {
            editPage.classList.remove('active', 'slide-in');
            editPage.classList.add('slide-from-right');
            listPage.classList.remove('slide-out');
            listPage.classList.add('slide-in', 'active');
            setTimeout(() => { editPage.classList.remove('slide-from-right'); }, 300);
        }
        if (NavigationManager.current() === 'relationship-edit') {
            NavigationManager.pop();
        }
    },

    _renderEditSharedEvents() {
        const container = document.getElementById('rel-edit-events-list');
        if (!container) return;
        if (this._editSharedEvents.length === 0) {
            container.innerHTML = '<div class="rel-edit-events-empty">暂无共同事件</div>';
            return;
        }
        container.innerHTML = this._editSharedEvents.map((e, i) => `
            <div class="rel-edit-event-item">
                <div class="rel-edit-event-info">
                    <span class="rel-edit-event-date">${e.date || ''}</span>
                    <span class="rel-edit-event-text">${e.event || ''}</span>
                </div>
                <button class="rel-edit-event-delete" data-index="${i}">✕</button>
            </div>
        `).join('');
        container.querySelectorAll('.rel-edit-event-delete').forEach(btn => {
            btn.addEventListener('click', () => {
                this._removeSharedEventFromForm(parseInt(btn.dataset.index));
                vibrate();
            });
        });
    },

    _addSharedEventFromForm() {
        if (this._editSharedEvents.length >= 20) { alert('共同事件最多20条'); return; }
        const date = prompt('事件日期（如 2025-08）：');
        if (date === null) return;
        const event = prompt('事件描述：');
        if (event === null || !event.trim()) return;
        this._editSharedEvents.push({ date: date.trim(), event: event.trim() });
        this._renderEditSharedEvents();
    },

    _removeSharedEventFromForm(index) {
        if (index >= 0 && index < this._editSharedEvents.length) {
            this._editSharedEvents.splice(index, 1);
            this._renderEditSharedEvents();
        }
    },

    _updateIntimacyDisplay(value) {
        const display = document.getElementById('rel-edit-intimacy-value');
        if (!display) return;
        display.textContent = value;
        display.classList.remove('level-low', 'level-mid', 'level-high', 'level-max');
        if (value >= 8) display.classList.add('level-max');
        else if (value >= 5) display.classList.add('level-high');
        else if (value >= 3) display.classList.add('level-mid');
        else display.classList.add('level-low');
    },

    // ============================
    // ======= 事件绑定 ===========
    // ============================

    /**
     * 初始化关系网列表页的事件绑定
     * 应在 DOMContentLoaded 或 init 中调用
     */
    initUI() {
        // 分类 tab 切换
        const tabsContainer = document.getElementById('rel-category-tabs');
        if (tabsContainer) {
            tabsContainer.addEventListener('click', (e) => {
                const tab = e.target.closest('.rel-tab-item');
                if (!tab) return;
                const category = tab.dataset.category;
                if (category === this._currentCategory) return;

                // 切换 active
                tabsContainer.querySelectorAll('.rel-tab-item').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                this._currentCategory = category;

                this.renderCards();
                vibrate();
            });
        }

        // 右上角「+」按钮
        const addBtn = document.getElementById('rel-add-btn');
        if (addBtn) {
            addBtn.addEventListener('click', () => {
                vibrate();
                this._showTypeModal();
            });
        }

        // 类型选择弹窗 - 绑定已有人设
        const linkedOption = document.getElementById('rel-type-linked');
        if (linkedOption) {
            linkedOption.addEventListener('click', () => {
                vibrate();
                this._showPersonaPicker();
            });
        }

        // 类型选择弹窗 - 创建NPC
        const npcOption = document.getElementById('rel-type-npc');
        if (npcOption) {
            npcOption.addEventListener('click', () => {
                vibrate();
                this._hideTypeModal();
                this.openRelationshipEdit('new-npc', {});
            });
        }

        // 类型选择弹窗 - 取消
        const typeCancel = document.getElementById('rel-type-cancel');
        if (typeCancel) {
            typeCancel.addEventListener('click', () => {
                vibrate();
                this._hideTypeModal();
            });
        }

        // 类型选择弹窗 - 遮罩关闭
        const typeMask = document.querySelector('#rel-type-modal .rel-type-modal-mask');
        if (typeMask) {
            typeMask.addEventListener('click', () => {
                this._hideTypeModal();
            });
        }

        // 人设选择器 - 关闭按钮
        const pickerClose = document.getElementById('rel-picker-close');
        if (pickerClose) {
            pickerClose.addEventListener('click', () => {
                vibrate();
                this._hidePersonaPicker();
            });
        }

        // 人设选择器 - 遮罩关闭
        const pickerMask = document.querySelector('#rel-picker-modal .rel-picker-mask');
        if (pickerMask) {
            pickerMask.addEventListener('click', () => {
                this._hidePersonaPicker();
            });
        }

        // ===== 编辑页事件 =====

        // 保存按钮
        const saveBtn = document.getElementById('rel-edit-save-btn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => { vibrate(); this._saveRelationship(); });
        }

        // NPC详细人设开关 → 控制详细字段区域显隐
        const npcDetailedToggle = document.getElementById('rel-edit-npc-detailed-toggle');
        if (npcDetailedToggle) {
            npcDetailedToggle.addEventListener('change', function() {
                const simpleSection = document.getElementById('rel-edit-npc-simple-section');
                const detailedSection = document.getElementById('rel-edit-npc-detailed-section');
                if (this.checked) {
                    if (simpleSection) simpleSection.style.display = 'none';
                    if (detailedSection) detailedSection.style.display = '';
                } else {
                    if (simpleSection) simpleSection.style.display = '';
                    if (detailedSection) detailedSection.style.display = 'none';
                    ['rel-edit-npc-gender', 'rel-edit-npc-age', 'rel-edit-npc-birthday',
                     'rel-edit-npc-identity', 'rel-edit-npc-personality', 'rel-edit-npc-appearance',
                     'rel-edit-npc-communication', 'rel-edit-npc-lifestyle', 'rel-edit-npc-background'
                    ].forEach(id => {
                        const el = document.getElementById(id);
                        if (el) el.value = '';
                    });
                }
                vibrate();
            });
        }

        // 互加微信开关 → 控制备注名输入框显隐
        const hasWechatToggle = document.getElementById('rel-edit-has-wechat');
        if (hasWechatToggle) {
            hasWechatToggle.addEventListener('change', () => {
                const remarkSec = document.getElementById('rel-edit-wechat-remark-section');
                if (remarkSec) remarkSec.style.display = hasWechatToggle.checked ? '' : 'none';
            });
        }

        // 分类 pill 选择
        const catSelector = document.getElementById('rel-edit-category-selector');
        if (catSelector) {
            catSelector.addEventListener('click', (e) => {
                const pill = e.target.closest('.rel-edit-cat-pill');
                if (!pill) return;
                catSelector.querySelectorAll('.rel-edit-cat-pill').forEach(p => p.classList.remove('active'));
                pill.classList.add('active');
                vibrate();
            });
        }

        // 亲密度滑块
        const intimacySlider = document.getElementById('rel-edit-intimacy');
        if (intimacySlider) {
            intimacySlider.addEventListener('input', (e) => {
                this._updateIntimacyDisplay(parseInt(e.target.value));
            });
        }

        // 添加共同事件
        const addEventBtn = document.getElementById('rel-edit-add-event-btn');
        if (addEventBtn) {
            addEventBtn.addEventListener('click', () => { vibrate(); this._addSharedEventFromForm(); });
        }

        // NPC头像上传
        const npcAvatarUpload = document.getElementById('rel-edit-npc-avatar-upload');
        const npcAvatarFile = document.getElementById('rel-edit-npc-avatar-file');
        if (npcAvatarUpload && npcAvatarFile) {
            npcAvatarUpload.addEventListener('click', () => npcAvatarFile.click());
            npcAvatarFile.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (!file) return;
                compressImageFile(file, 800, 0.8).then(dataUrl => {
                    this._editNpcAvatar = dataUrl;
                    this._editNpcAvatarPath = null;
                    const preview = document.getElementById('rel-edit-npc-avatar-preview');
                    if (preview) preview.innerHTML = `<img src="${dataUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;">`;
                });
                npcAvatarFile.value = '';
            });
        }

        // 删除关系按钮
        const relEditDeleteBtn = document.getElementById('rel-edit-delete-btn');
        if (relEditDeleteBtn) {
            relEditDeleteBtn.addEventListener('click', () => {
                vibrate();
                if (!this._editingRelId) return;
                if (confirm('确定删除此关系？')) {
                    this.delete(this._editingRelId).then(() => {
                        this._returnToListFromEdit();
                        this.loadAndRenderList();
                    });
                }
            });
        }

        console.log('[RelationshipManager] UI 事件已绑定');
    }
};

// ===== 导出到全局 =====
window.RelationshipManager = RelationshipManager;

// ===== DOM 加载完成后初始化 UI =====
document.addEventListener('DOMContentLoaded', () => {
    RelationshipManager.initUI();
});
