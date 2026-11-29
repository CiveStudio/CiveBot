// 🎵 点歌台：Meting 本地源搜索 + 歌词 + 播放直链，网易云直连降级

// 🎵 点歌搜索：Meting 本地源优先，被拦/挂了自动降级网易云直连
async function searchNeteaseMusic(keyword) {
    let searchKeyword = keyword.replace(/的/g, ' ').trim();
    // ① Meting 本地源：多源轮询
    for (const src of ['netease', 'tencent', 'kuwo', 'migu']) {
        try {
            console.log(`🎵 
            Meting[${src}]搜索: ${searchKeyword}`);
            const res = await fetch(`http://127.0.0.1:5200/api.php?types=search&source=${src}&name=${encodeURIComponent(searchKeyword)}&count=3&pages=1`, {
                signal: AbortSignal.timeout(8000),
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36' }
            });
            const list = await res.json();
            if (!Array.isArray(list)) { console.log('Meting 被拦截，切换网易云直连'); break; }
            if (list.length === 0) { console.log(`Meting[${src}]没搜到，换下一个源`); continue; }
            const s = list[0];
            let cover = '';
            try {
                const pRes = await fetch(`http://127.0.0.1:5200/api.php?types=pic&source=${s.source || src}&id=${s.pic_id}&size=300`, { signal: AbortSignal.timeout(8000) });
                const pJson = await pRes.json();
                cover = (pJson && pJson.url) || '';
            } catch (e) {}
            const artist = (s.artist || []).join('/');
            console.log(`🎵 搜到了: ${s.name} - ${artist}`);
            return { id: s.id, name: s.name, artist, cover, source: s.source || src, urlId: s.url_id || s.id, lyricId: s.lyric_id || s.id };
        } catch (e) {
            console.log(`Meting[${src}]不可用:`, e.message);
            break;
        }
    }
    // ② 网易云直连降级
    const apis = [
        `https://music.163.com/api/search/get/web?csrf_token=&s=${encodeURIComponent(searchKeyword)}&type=1&offset=0&total=true&limit=5`,
        `https://music.163.com/api/search/get?s=${encodeURIComponent(searchKeyword)}&type=1&limit=5`
    ];
    for (const api of apis) {
        try {
            console.log(`🎵 搜索网易云: ${searchKeyword}`);
            const res = await fetch(api, {
                signal: AbortSignal.timeout(8000),
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36', 'Referer': 'https://music.163.com', 'Cookie': 'os=pc' }
            });
            const json = await res.json();
            const songs = json.result && json.result.songs;
            if (songs && songs.length > 0) {
                let song = songs.find(s => s.name.includes(searchKeyword) || searchKeyword.includes(s.name)) || songs[0];
                const artist = song.artists.map(a => a.name).join('/');
                console.log(`🎵 搜到了: ${song.name} - ${artist}`);
                return { id: song.id, name: song.name, artist, cover: song.album ? song.album.picUrl : '', source: 'netease', urlId: song.id, lyricId: song.id };
            }
            console.log('🎵 接口通了，但没搜到结果');
            return null;
        } catch (e) {
            console.log('网易云接口失败:', e.message);
        }
    }
    return null;
}

// 🎼 真实歌词搜索：本地多源优先，网易云直连
async function fetchNeteaseLyric(keyword) {
    try {
        const song = await searchNeteaseMusic(keyword);
        if (!song) return null;
        console.log(`🎼 曲库找到《${song.name}》- ${song.artist}，正在取歌词...`);
        let lrc = '';
        try {
            const res = await fetch(`http://127.0.0.1:5200/api.php?types=lyric&source=${song.source}&id=${song.lyricId}`, {
                signal: AbortSignal.timeout(8000),
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36' }
            });
            const json = await res.json();
            lrc = (json && json.lyric) || '';
        } catch (e) {}
        if (!lrc && song.source === 'netease') {
            const res2 = await fetch(`https://music.163.com/api/song/lyric?id=${song.id}&lv=1&kv=1&tv=-1`, {
                signal: AbortSignal.timeout(8000),
                headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36', 'Referer': 'https://music.163.com', 'Cookie': 'os=pc' }
            });
            const json2 = await res2.json();
            lrc = (json2.lrc && json2.lrc.lyric) || '';
        }
        if (!lrc) return null;
        const lines = lrc.split('\n')
            .map(l => l.replace(/\[[^\]]*\]/g, '').trim())
            .filter(l => l && !/^(作词|作曲|编曲|制作|演唱|混音|和声|吉他|键盘|贝斯|鼓|歌词|专辑|发行|出品)/.test(l));
        const full = lines.join(' ').replace(/\s+/g, ' ').trim();
        if (!full) return null;
        let clip = full.slice(0, 55);
        const cut = Math.max(clip.lastIndexOf('。'), clip.lastIndexOf('！'), clip.lastIndexOf('？'), clip.lastIndexOf('，'), clip.lastIndexOf('；'));
        if (cut > 20) clip = clip.slice(0, cut + 1);
        console.log(`🎼 歌词拿到了：${clip.slice(0, 20)}...`);
        return clip;
    } catch (e) {
        console.log('歌词获取失败:', e.message);
        return null;
    }
}

// 🎧 播放直链获取（Meting 单源，失败返回空）
async function gdGetPlayUrl(songInfo) {
    try {
        const res = await fetch(`http://127.0.0.1:5200/api.php?types=url&source=${songInfo.source}&id=${songInfo.urlId}&br=320`, {
            signal: AbortSignal.timeout(8000),
            headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36' }
        });
        const json = await res.json();
        return (json && json.url) || '';
    } catch (e) {
        console.log('播放直链获取失败:', e.message);
        return '';
    }
}

// 💿 专辑搜索
async function searchAlbum(name) {
    try {
        const res = await fetch(`http://127.0.0.1:5200/api.php?types=album-search&name=${encodeURIComponent(name)}&count=5`, { signal: AbortSignal.timeout(10000) });
        const list = await res.json();
        if (!Array.isArray(list) || !list.length) return null;
        const a = list[0];
        const artists = (a.artists || []).map(x => x.name || x).join('/');
        return { id: a.id, name: a.name, artist: artists, picUrl: a.picUrl || '', size: a.size || 0 };
    } catch (e) { console.log('专辑搜索失败:', e.message); return null; }
}

// 💿 专辑内歌曲列表
async function albumSongs(albumId) {
    try {
        const res = await fetch(`http://127.0.0.1:5200/api.php?types=album-songs&source=netease&id=${albumId}`, { signal: AbortSignal.timeout(20000) });
        const list = await res.json();
        return Array.isArray(list) ? list : [];
    } catch (e) { console.log('专辑歌曲获取失败:', e.message); return []; }
}

// 🏷️ 下载 mp3 + 写 ID3 标签（标题/歌手/专辑/封面/歌词）
async function downloadTagged(song, albumName, br = 192) {
    const NodeID3 = require('node-id3');
    try {
        const uRes = await fetch(`http://127.0.0.1:5200/api.php?types=url&source=netease&id=${song.url_id || song.id}&br=${br}`, { signal: AbortSignal.timeout(15000) });
        const uJson = await uRes.json();
        if (!uJson || !uJson.url) return null;
        const aRes = await fetch(uJson.url, { signal: AbortSignal.timeout(90000) });
        if (!aRes.ok) return null;
        const audio = Buffer.from(await aRes.arrayBuffer());
        if (audio.length < 100 * 1024) return null;

                let cover = null;
        try {
            // 单曲：songInfo 自带 cover URL；专辑歌曲：用 pic_id 换封面
            let coverUrl = song.cover || '';
            if (!coverUrl && song.pic_id) {
                const pRes = await fetch(`http://127.0.0.1:5200/api.php?types=pic&source=netease&id=${song.pic_id}&size=500`, { signal: AbortSignal.timeout(10000) });
                const pJson = await pRes.json();
                if (pJson && pJson.url) coverUrl = pJson.url;
            }
            if (coverUrl) {
                const buf = Buffer.from(await (await fetch(coverUrl, { signal: AbortSignal.timeout(10000) })).arrayBuffer());
                cover = { mime: 'image/jpeg', type: 3, description: 'cover', imageBuffer: buf };
            }
        } catch (e) {}

        let lyric = '';
        try {
            const lRes = await fetch(`http://127.0.0.1:5200/api.php?types=lyric&source=netease&id=${song.lyric_id || song.id}`, { signal: AbortSignal.timeout(10000) });
            const lJson = await lRes.json();
            lyric = (lJson && lJson.lyric) || '';
        } catch (e) {}

        const artist = Array.isArray(song.artist) ? song.artist.join('/') : (song.artist || '');
        const tags = { title: song.name || '', artist, album: albumName || '' };
        if (cover) tags.image = cover;
        if (lyric) tags.unsynchronisedLyrics = { language: 'chi', text: lyric };
        return NodeID3.write(tags, audio);
    } catch (e) { console.log('下载/打标签失败:', e.message); return null; }
}

module.exports = { searchNeteaseMusic, fetchNeteaseLyric, gdGetPlayUrl, searchAlbum, albumSongs, downloadTagged };