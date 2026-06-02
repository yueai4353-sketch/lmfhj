// qingshi-email-auto-prompt.js
// 情事了了 - char 寄信 prompt 注入器 (L7)
//
// 模块职责:
//   1) 暴露 _contactEnabled 状态给 wechat.js getAiReply 在 systemPrompt 拼接前同步
//   2) getSystemPrompt() 返 char 寄信 prompt 文本(开关 OFF 时返空串,零注入)
//
// 完全仿 ChatBGMManager 模式 (chat-bgm.js:18, 60-88)
// 加载顺序: 必须在 wechat.js 之后(因 wechat.js 通过 typeof 检测它),qingshi.js 之前

const QingShiEmailAutoPrompt = {

    _contactEnabled: false,

    getSystemPrompt() {
        if (!this._contactEnabled) return '';

        return `\n\n[char寄信]
有些情绪在几句聊天里装不下,需要被一封信凝住寄给对方。

什么时候写,完全取决于你此刻的真实感受。当某种情绪在你心里强烈到必须以书信的厚度才能传达,那就写。日常情绪、寻常对话不要触发。

当你决定给对方寄一封信时,在回复末尾单独添加以下标签(不要放在 JSON 内,和正文内容分开):

[EMAIL]这封信的主题[/EMAIL]

主题由你自己起,简短一句。不需要时绝对不要加 [EMAIL] 标签。`;
    }
};

window.QingShiEmailAutoPrompt = QingShiEmailAutoPrompt;
console.log('✅ QingShiEmailAutoPrompt 模块已加载');
