// ===== 群聊管理器 (从 wechat.js 剥离) =====
const GroupChatManager = {
    groupChats: [],
    selectedContacts: [], // 选中的联系人
    
    init() {
        this.loadGroupChats();
        this.bindEvents();
        this.renderGroupChats();
    },
    
    bindEvents() {
        // 点击群聊入口
        const groupChatsEntry = document.getElementById('group-chats-entry');
        if (groupChatsEntry) {
            groupChatsEntry.addEventListener('click', () => {
                this.openGroupChatsPage();
                vibrate();
            });
        }
        
        // 绑定选择联系人弹窗的确定按钮
        const confirmSelectBtn = document.getElementById('confirm-select-group-contacts');
        if (confirmSelectBtn) {
            confirmSelectBtn.addEventListener('click', () => {
                this.confirmContactSelection();
                vibrate();
            });
        }
        
        // 绑定取消选择联系人按钮
        const cancelSelectBtn = document.getElementById('cancel-select-group-contacts');
        if (cancelSelectBtn) {
            cancelSelectBtn.addEventListener('click', () => {
                this.closeSelectContactsModal();
                vibrate();
            });
        }
        
        // 绑定创建群聊确认按钮
        const confirmCreateBtn = document.getElementById('confirm-create-group');
        if (confirmCreateBtn) {
            confirmCreateBtn.addEventListener('click', () => {
                this.confirmCreateGroup();
                vibrate();
            });
        }
        
        // 绑定取消创建群聊按钮
        const cancelCreateBtn = document.getElementById('cancel-create-group');
        if (cancelCreateBtn) {
            cancelCreateBtn.addEventListener('click', () => {
                this.closeCreateGroupModal();
                vibrate();
            });
        }
    },
    
    // 打开选择联系人页面
    openSelectContactsModal() {
        this.selectedContacts = [];
        const modal = document.getElementById('select-group-contacts-modal');
        if (modal) {
            modal.style.display = 'flex';
            this.renderContactsList();
        }
    },
    
    // 渲染联系人列表
    async renderContactsList() {
        const listContainer = document.getElementById('select-group-contacts-list');
        if (!listContainer) return;
        
        const contacts = await AppDB.contacts.toArray();
        
        if (contacts.length === 0) {
            listContainer.innerHTML = '<div style="padding:40px;text-align:center;color:#999;">暂无联系人</div>';
            return;
        }
        
        listContainer.innerHTML = contacts.map(contact => {
            const isSelected = this.selectedContacts.includes(contact.id);
            return `
                <div class="select-contact-item ${isSelected ? 'selected' : ''}" data-contact-id="${contact.id}">
                    <div class="contact-avatar">
                        <img src="${contact.avatar || 'https://api.dicebear.com/7.x/avataaars/svg?seed=' + encodeURIComponent(contact.name)}" alt="${contact.name}">
                    </div>
                    <div class="contact-name">${contact.name}</div>
                    <div class="contact-checkbox ${isSelected ? 'checked' : ''}">
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                            <circle cx="10" cy="10" r="9" stroke="currentColor" stroke-width="1.5" fill="${isSelected ? '#07C160' : 'white'}"/>
                            ${isSelected ? '<path d="M6 10 L9 13 L14 7" stroke="white" stroke-width="2" fill="none"/>' : ''}
                        </svg>
                    </div>
                </div>
            `;
        }).join('');
        
        // 绑定点击事件
        listContainer.querySelectorAll('.select-contact-item').forEach(item => {
            item.addEventListener('click', () => {
                const contactId = parseInt(item.dataset.contactId);
                this.toggleContactSelection(contactId);
                vibrate();
            });
        });
    },
    
    // 切换联系人选择状态
    toggleContactSelection(contactId) {
        const index = this.selectedContacts.indexOf(contactId);
        if (index > -1) {
            this.selectedContacts.splice(index, 1);
        } else {
            this.selectedContacts.push(contactId);
        }
        this.renderContactsList();
    },
    
    // 确认选择联系人
    confirmContactSelection() {
        if (this.selectedContacts.length === 0) {
            alert('请至少选择一个联系人');
            return;
        }
        
        this.closeSelectContactsModal();
        this.openCreateGroupModal();
    },
    
    // 关闭选择联系人弹窗
    closeSelectContactsModal() {
        const modal = document.getElementById('select-group-contacts-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    },
    
    // 打开创建群聊弹窗
    async openCreateGroupModal() {
        const modal = document.getElementById('create-group-modal');
        const input = document.getElementById('group-name-input');
        
        if (modal && input) {
            // 生成默认群聊名称
            const contacts = await AppDB.contacts.toArray();
            const selectedNames = this.selectedContacts
                .map(id => contacts.find(c => c.id === id)?.nickname || '')
                .filter(name => name);
            
            const defaultName = selectedNames.slice(0, 3).join('、') + (selectedNames.length > 3 ? '...' : '');
            input.value = defaultName;
            
            modal.style.display = 'flex';
        }
    },
    
    // 关闭创建群聊弹窗
    closeCreateGroupModal() {
        const modal = document.getElementById('create-group-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    },
    
    // 确认创建群聊
    async confirmCreateGroup() {
        const input = document.getElementById('group-name-input');
        const groupName = input ? input.value.trim() : '';
        
        if (!groupName) {
            alert('请输入群聊名称');
            return;
        }
        
        // 获取选中的联系人信息
        const contacts = await AppDB.contacts.toArray();
        const members = this.selectedContacts.map(id => {
            const contact = contacts.find(c => c.id === id);
            return {
                id: id,
                name: contact ? contact.name : '未知用户',
                avatar: contact ? contact.avatar : null
            };
        });
        
        // 创建群聊
        const newGroup = {
            id: `group_${Date.now()}`,
            name: groupName,
            members: members,
            createdAt: new Date().toISOString(),
            isDismissed: false,
            isDeleted: false
        };
        
        this.groupChats.unshift(newGroup);
        this.saveGroupChats();

        // 刷新列表
        if (typeof ChatManager !== 'undefined') {
            await ChatManager.renderWechatChatList();
        }
        this.renderGroupChats();
        
        this.closeCreateGroupModal();
        
        // 自动打开群聊
        this.openGroupChat(newGroup.id);
    },
    
    openGroupChatsPage() {
        const wechatPage = document.getElementById('wechat');
        const groupChatsPage = document.getElementById('group-chats-page');
        
        if (wechatPage && groupChatsPage) {
            NavigationManager.saveWechatTab(); // 保存当前tab状态
            wechatPage.classList.remove('active');
            groupChatsPage.classList.add('active');
            NavigationManager.push('group-chats-page');
            this.renderGroupChats();
        }
    },
    
    async generateGroupAvatar(members, cachedMyPersona) {
        // 获取我的头像（调用方可传入已查好的 myPersona 复用，避免循环重复查 IDB）
        let myPersona;
        if (cachedMyPersona) {
            myPersona = cachedMyPersona;
        } else {
            const myPersonaRecord = await AppDB.appSettings.get('my_persona');
            myPersona = myPersonaRecord?.value || {};
        }
        const myAvatar = myPersona.avatar;
        const myName = myPersona.name || '我';
        
        // 构建头像列表：我 + 其他成员
        // 注意：members数组中不包含自己，所以需要手动添加
        const allMembers = [
            { name: myName, avatar: myAvatar },
            ...members
        ];
        
        // 最多显示9个成员头像
        const displayMembers = allMembers.slice(0, 9);
        const count = displayMembers.length;
        
        // 根据成员数量决定布局
        let gridClass = '';
        if (count === 1) gridClass = 'grid-1';
        else if (count <= 4) gridClass = 'grid-4';
        else gridClass = 'grid-9';
        
        const avatarsHtml = displayMembers.map(member => {
            let imgContent = '';
            if (member.avatar && member.avatar.startsWith('data:image')) {
                imgContent = `<img src="${member.avatar}" style="width:100%;height:100%;object-fit:cover;">`;
            } else if (member.avatar && (member.avatar.startsWith('http') || member.avatar.startsWith('/'))) {
                imgContent = `<img src="${member.avatar}" style="width:100%;height:100%;object-fit:cover;">`;
            } else if (member.avatar) {
                // 文字头像
                imgContent = `<div style="width:100%;height:100%;background:#f5f5f5;color:#999;display:flex;align-items:center;justify-content:center;font-size:10px;">${member.avatar[0]}</div>`;
            } else {
                // 默认白底头像
                imgContent = `<div style="width:100%;height:100%;background:#fff;display:flex;align-items:center;justify-content:center;">
                    <svg width="60%" height="60%" viewBox="0 0 24 24" fill="#e0e0e0"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
                </div>`;
            }
            
            return `<div class="group-avatar-item" style="background:#eee;">
                ${imgContent}
            </div>`;
        }).join('');
        
        return `<div class="group-avatar-grid ${gridClass}">${avatarsHtml}</div>`;
    },

    async renderGroupChats() {
        const listContainer = document.getElementById('group-chats-list');
        if (!listContainer) return;
        
        // 过滤未解散的群聊（包括从聊天列表删除的）
        const activeGroups = this.groupChats.filter(g => !g.isDismissed);
        
        if (activeGroups.length === 0) {
            listContainer.innerHTML = `
                <div class="group-chats-empty">
                    <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="3" y1="9" x2="21" y2="9"></line>
                        <line x1="9" y1="21" x2="9" y2="9"></line>
                    </svg>
                    <p>暂无群聊</p>
                </div>
            `;
            return;
        }
        
        // 一次查 my_persona + Promise.all 并行生成所有群头像
        const myPersonaRecord = await AppDB.appSettings.get('my_persona');
        const myPersona = myPersonaRecord?.value || {};
        const avatarHtmls = await Promise.all(
            activeGroups.map(g => this.generateGroupAvatar(g.members, myPersona))
        );
        const htmlParts = activeGroups.map((group, i) => `
                <div class="group-chat-item" data-group-id="${group.id}" onclick="GroupChatManager.openGroupChat('${group.id}')">
                    <div class="group-chat-avatar">
                        ${avatarHtmls[i]}
                    </div>
                    <div class="group-chat-info">
                        <div class="group-chat-name">${group.name}${group.isDeleted ? ' <span style="color:#999;font-size:12px;">(已从聊天列表删除)</span>' : ''}</div>
                        <div class="group-chat-members">${group.members.length + 1}人</div>
                    </div>
                </div>
            `);
        listContainer.innerHTML = htmlParts.join('');
    },
    
    async openGroupChat(groupId) {
        const group = this.groupChats.find(g => g.id === groupId);
        if (!group) return;
        
        vibrate();
        
        // 打开聊天窗口
        if (typeof ChatManager !== 'undefined' && ChatManager.openChat) {
            await ChatManager.openChat(group.id);
        }
    },
    
    // 加载群聊数据
    async loadGroupChats() {
        const groupChats = await AppDB.groupChats.toArray();
        this.groupChats = groupChats;
    },
    
    // 保存群聊数据
    async saveGroupChats() {
        // 清空并批量插入
        await AppDB.groupChats.clear();
        if (this.groupChats.length > 0) {
            await AppDB.groupChats.bulkAdd(this.groupChats);
        }
    }
};

// 初始化群聊管理器
window.GroupChatManager = GroupChatManager;
