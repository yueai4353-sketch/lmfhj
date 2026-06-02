/**
 * music-core.js
 * 音乐相关公共工具：本地搜索、在线搜索、歌词、LRC 解析
 *
 * 被 chat-bgm.js（情绪 BGM）和 shared-screen.js 内的 MusicPlayer（共伴音乐）共用。
 *
 * 抽离自 chat-bgm.js（行为完全保留 + 新增本地接口）：
 *   - searchMusicAll  (原 line 167-214) — 现在前置 searchLocal
 *   - searchMusic     (原 line 217-220) — 单结果包装
 *   - fetchLyrics     (原 line 323-335)
 *   - parseLRC        (原 line 337-349)
 *
 * 新增：
 *   - searchLocal: 第 0 接口（最高优先级），从 AppDB.musics 找用户已添加的歌
 */
const MusicCore = {
    // 接口地址（原 ChatBGMManager.workerUrl / miguProxyUrl）
    workerUrl: 'https://rain520continuous927.win',
    miguProxyUrl: 'https://1418536257-234tlkeixr.ap-guangzhou.tencentscf.com',

    // ==================== 第 0 接口：本地音乐库 ====================
    /**
     * 在用户的本地歌库（AppDB.musics）中匹配
     * @returns {object|null} {url, title, artist, cover, source:'local', _localId} 或 null
     *
     * ⚠️ 返回的 url 若是 blob: 协议（local-small 源），调用方需在切换/停止时
     *    URL.revokeObjectURL(url) 否则会持有 Blob 引用导致内存泄漏。
     */
    async searchLocal(song, artist) {
        if (typeof AppDB === 'undefined' || !AppDB.musics) return null;

        try {
            const allSongs = await AppDB.musics.toArray();
            if (!allSongs.length) return null;

            const songKw = (song || '').trim().toLowerCase();
            const artistKw = (artist || '').trim().toLowerCase();
            if (!songKw) return null;

            // 过滤可播条目 + 双向 includes 匹配
            const candidates = allSongs.filter(s => {
                // 大文件无 blob，BGM 场景无法弹"重选"对话框，跳过
                if (s.source === 'local-large') return false;
                if (s.source === 'local-small' && !s.blob) return false;
                if ((s.source === 'url' || s.source === 'online') && !s.audioUrl) return false;

                const t = (s.title || '').toLowerCase();
                const a = (s.artist || '').toLowerCase();
                const titleHit = t === songKw || t.includes(songKw) || songKw.includes(t);
                const artistHit = !artistKw || a === artistKw || a.includes(artistKw) || artistKw.includes(a);
                return titleHit && artistHit;
            });

            if (!candidates.length) return null;

            // 完全匹配优先
            candidates.sort((a, b) => {
                const aExact = (a.title || '').toLowerCase() === songKw ? 0 : 1;
                const bExact = (b.title || '').toLowerCase() === songKw ? 0 : 1;
                return aExact - bExact;
            });

            const match = candidates[0];

            // 生成可播放 URL
            let url = null;
            if (match.source === 'local-small' && match.blob) {
                url = URL.createObjectURL(match.blob);
            } else if (match.source === 'url' || match.source === 'online') {
                url = match.audioUrl;
            }
            if (!url) return null;

            return {
                url,
                title: match.title,
                artist: match.artist,
                cover: match.cover || '',
                source: 'local',
                _localId: match.id
            };
        } catch (e) {
            console.warn('[MusicCore] 本地搜索失败:', e);
            return null;
        }
    },

    // ==================== 在线三级降级搜索（前置本地） ====================
    /**
     * 返回所有可用音源数组（按优先级排列）：本地 > 咪咕 > 酷我 > 网易云
     */
    async searchMusicAll(song, artist, version) {
        const q = version ? `${song} ${artist} ${version}` : `${song} ${artist}`;
        const songKeyword = song.trim().split(/\s+/)[0] || '';
        const artistKeyword = (artist || '').trim().toLowerCase();
        // 推广关键词（避免泄露平台名 / 屏蔽推广曲）
        const promoPattern = /(广告|推广|赞助|宣传|网易云音乐|QQ音乐|咪咕音乐|酷狗音乐|酷我音乐|腾讯音乐|Spotify|Apple Music)/i;
        // 公共校验：标题含歌名 + 歌手双向 includes 软匹配 + 不含推广关键词
        const isValidResult = (data) => {
            if (!data.url) return false;
            const title = data.title || '';
            const dataArtist = (data.artist || '').toLowerCase();
            if (songKeyword && !title.includes(songKeyword)) return false;
            if (artistKeyword && !dataArtist.includes(artistKeyword) && !artistKeyword.includes(dataArtist)) return false;
            if (promoPattern.test(`${title} ${dataArtist}`)) return false;
            return true;
        };
        const results = [];

        // ── 第 0 级：本地音乐库（最高优先级）──
        const local = await this.searchLocal(song, artist);
        if (local) {
            results.push(local);
            console.log('[MusicCore] 本地命中:', local.title, '-', local.artist);
        }

        // ── 第 1 级:咪咕（国内源，版权最全，无需 VIP）──
        if (this.miguProxyUrl) {
            try {
                const resp = await fetch(`${this.miguProxyUrl}/search?q=${encodeURIComponent(q)}`);
                if (resp.ok) {
                    const data = await resp.json();
                    if (isValidResult(data)) {
                        results.push({ ...data, source: 'migu' });
                        console.log('[MusicCore] 咪咕找到:', data.title);
                    }
                }
            } catch (e) {}
        }

        // ── 第 2 级：酷我（通过 CF Worker）──
        try {
            const resp = await fetch(`${this.workerUrl}/music/search?q=${encodeURIComponent(q)}`);
            if (resp.ok) {
                const data = await resp.json();
                if (isValidResult(data)) {
                    results.push({ ...data, source: 'kuwo' });
                    console.log('[MusicCore] 酷我找到:', data.title);
                }
            }
        } catch (e) {}

        // ── 第 3 级：网易云（通过腾讯云 SCF 代理，国内 IP 不被封）──
        if (this.miguProxyUrl) {
            try {
                const resp = await fetch(`${this.miguProxyUrl}/netease/search?q=${encodeURIComponent(q)}`);
                if (resp.ok) {
                    const data = await resp.json();
                    if (isValidResult(data)) {
                        results.push({ ...data, source: 'netease' });
                        console.log('[MusicCore] 网易云找到:', data.title);
                    }
                }
            } catch (e) {}
        }

        console.log(`[MusicCore] 搜索完成: ${results.length}个音源 "${song} ${artist}"`);
        return results;
    },

    /** 单结果包装：返回第一个或 null */
    async searchMusic(song, artist, version) {
        const all = await this.searchMusicAll(song, artist, version);
        return all.length > 0 ? all[0] : null;
    },

    // ==================== LRCLIB 歌词（通过 Worker 代理） ====================
    async fetchLyrics(song, artist) {
        try {
            const url = `${this.workerUrl}/lyrics/search?track_name=${encodeURIComponent(song)}&artist_name=${encodeURIComponent(artist)}`;
            const resp = await fetch(url);
            if (!resp.ok) return null;
            const results = await resp.json();
            if (!Array.isArray(results) || results.length === 0) return null;
            const match = results.find(r => r.syncedLyrics) || results[0];
            return match.syncedLyrics ? this.parseLRC(match.syncedLyrics) : null;
        } catch (e) {
            return null;
        }
    },

    /** LRC 文本 → [{time, text}] */
    parseLRC(lrcText) {
        const lines = lrcText.split('\n');
        const result = [];
        for (const line of lines) {
            const m = line.match(/\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/);
            if (m) {
                const time = parseInt(m[1]) * 60 + parseInt(m[2]) + parseInt(m[3]) / (m[3].length === 3 ? 1000 : 100);
                const text = m[4].trim();
                if (text) result.push({ time, text });
            }
        }
        return result.sort((a, b) => a.time - b.time);
    }
};

window.MusicCore = MusicCore;
