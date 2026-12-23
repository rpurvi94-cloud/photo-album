/* =========================================================
 * Cherish • Photo Diary (IndexedDB Storage + 3D Export)
 * ========================================================= */

const DB_NAME = 'CherishPhotoDiaryDB';
const DB_VERSION = 1;
let db = null;

// App State
let albums = [];
let activeAlbumId = null;
let isBookOpen = false;
let currentSpread = 0; // 0 = Pages 1-2, 1 = Pages 3-4, etc.
let activeSiteTheme = 'site-theme-bunny';
let activeStickerCat = 'bows';
let activePhotoId = null;
let cameraTarget = 'photo'; // 'photo' or 'cover'
let cameraStream = null;
let capturedDataUrl = null;
let lullabyLoop = null;
let lullabyOn = false;

const COVER_STYLES = [
    { id: 'cover-linen', name: 'White Linen' },
    { id: 'cover-gingham', name: 'Blush Gingham' },
    { id: 'cover-lavender', name: 'Lavender' },
    { id: 'cover-matcha', name: 'Matcha Sage' },
    { id: 'cover-sky', name: 'Sky Clouds' },
    { id: 'cover-polka', name: 'Strawberry Milk' },
    { id: 'cover-checker', name: 'Golden Check' },
    { id: 'cover-kraft', name: 'Vintage Kraft' },
    { id: 'cover-midnight', name: 'Starry Night' },
    { id: 'cover-blossom', name: 'Cherry Blossom' },
    { id: 'cover-terracotta', name: 'Terracotta' }
];

const SITE_THEMES = [
    { id: 'site-theme-bunny', name: 'Bunny Picnic', motif: '🐰', swatch: 'linear-gradient(135deg, #fff8f1, #f8dfe2)' },
    { id: 'site-theme-midnight', name: 'Moonlit Lavender', motif: '🌙', swatch: 'linear-gradient(135deg, #282945, #9994cf)' },
    { id: 'site-theme-strawberry', name: 'Strawberry Lace', motif: '🍓', swatch: 'linear-gradient(135deg, #fff6f1, #f4a8b2)' },
    { id: 'site-theme-cloud', name: 'Angel Cloud', motif: '🪽', swatch: 'linear-gradient(135deg, #e1f7ff, #d9c9f4)' },
    { id: 'site-theme-botanical', name: 'Botanical Keepsake', motif: '🌿', swatch: 'linear-gradient(135deg, #f7efd9, #849374)' },
    { id: 'site-theme-holo', name: 'Starlight Holo', motif: '✨', swatch: 'linear-gradient(135deg, #ffe2ed, #e5dcff, #d8f6f7)' }
];

const STICKER_CATEGORIES = [
    { id: 'bows', label: 'Bows & Hearts', items: ['🎀','💗','💖','💕','🩷','💝','🫶','💌'] },
    { id: 'nature', label: 'Flowers', items: ['🌸','🌼','🌷','🌻','🍀','🌿','🍓','☁️'] },
    { id: 'stars', label: 'Sparkles', items: ['✨','⭐','🌟','🌙','💫','🪐','🦋','🌈'] },
    { id: 'cute', label: 'Cute & Food', items: ['🧸','🐰','🍰','☕','🥐','🍨','📸','🎵'] },
    { id: 'words', label: 'Words', items: ['memories','best day','xoxo','picnic','vibes','magic'] }
];

// ========================
// IndexedDB Helpers
// ========================
function openDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = e => {
            const database = e.target.result;
            if (!database.objectStoreNames.contains('state')) {
                database.createObjectStore('state');
            }
        };
        req.onsuccess = e => resolve(e.target.result);
        req.onerror = e => reject(e.target.error);
    });
}

function dbGet(key) {
    return new Promise(resolve => {
        const tx = db.transaction('state', 'readonly');
        const req = tx.objectStore('state').get(key);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
    });
}

function dbSet(key, value) {
    return new Promise(resolve => {
        const tx = db.transaction('state', 'readwrite');
        tx.objectStore('state').put(value, key);
        tx.oncomplete = () => resolve();
    });
}

async function persistAll() {
    await dbSet('albums', albums);
    await dbSet('activeAlbumId', activeAlbumId);
    await dbSet('activeSiteTheme', activeSiteTheme);
}

// ========================
// Initialization
// ========================
window.addEventListener('DOMContentLoaded', async () => {
    db = await openDB();
    const savedAlbums = await dbGet('albums');
    const savedActive = await dbGet('activeAlbumId');
    const savedTheme = await dbGet('activeSiteTheme');

    if (savedTheme) activeSiteTheme = savedTheme;
    applySiteTheme(activeSiteTheme, false);

    if (savedAlbums && savedAlbums.length) {
        albums = savedAlbums;
        activeAlbumId = savedActive || albums[0].id;
    } else {
        albums = [createAlbumObject('Cherish Diary', 'Picnics & Days')];
        activeAlbumId = albums[0].id;
        await persistAll();
    }
    renderAll();
});

function createAlbumObject(title, subtitle = 'Memories') {
    return {
        id: 'alb_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        title,
        subtitle,
        coverStyle: 'cover-linen',
        coverPhoto: null,
        photos: [],
        stickers: [] // { id, text, target: 'cover' | spreadNumber, x, y }
    };
}

function getActiveAlbum() {
    return albums.find(a => a.id === activeAlbumId) || albums[0];
}

// ========================
// Rendering
// ========================
function renderAll() {
    renderCover();
    renderCurrentSpread();
    updateBookVisibility();
}

function updateBookVisibility() {
    const closedEl = document.getElementById('closedBook');
    const openEl = document.getElementById('openBook');
    const prevBtn = document.getElementById('prevPageBtn');
    const nextBtn = document.getElementById('nextPageBtn');
    const toggleLabel = document.getElementById('toggleBookLabel');

    if (isBookOpen) {
        closedEl.classList.add('hidden');
        openEl.classList.remove('hidden');
        prevBtn.classList.remove('hidden');
        nextBtn.classList.remove('hidden');
        toggleLabel.textContent = 'Close Book';
    } else {
        closedEl.classList.remove('hidden');
        openEl.classList.add('hidden');
        prevBtn.classList.add('hidden');
        nextBtn.classList.add('hidden');
        toggleLabel.textContent = 'Open Book';
    }
}

function renderCover() {
    const album = getActiveAlbum();
    const coverEl = document.getElementById('closedBook');
    COVER_STYLES.forEach(s => coverEl.classList.remove(s.id));
    coverEl.classList.add(album.coverStyle || 'cover-linen');

    document.getElementById('coverTitleDisplay').textContent = album.title;
    document.getElementById('coverSubtitleDisplay').textContent = album.subtitle;

    const img = document.getElementById('coverPhotoImg');
    const ph = document.getElementById('coverPhotoPlaceholder');
    if (album.coverPhoto) {
        img.src = album.coverPhoto;
        img.classList.remove('hidden');
        ph.classList.add('hidden');
    } else {
        img.classList.add('hidden');
        ph.classList.remove('hidden');
    }
    renderStickersLayer('coverStickersLayer', 'cover');
}

function getTotalSpreads() {
    const album = getActiveAlbum();
    return Math.max(1, Math.ceil(album.photos.length / 8));
}

function renderCurrentSpread() {
    const album = getActiveAlbum();
    const totalSpreads = getTotalSpreads();
    if (currentSpread >= totalSpreads) currentSpread = totalSpreads - 1;

    const startIdx = currentSpread * 8;
    const leftGrid = document.getElementById('leftPageGrid');
    const rightGrid = document.getElementById('rightPageGrid');
    leftGrid.innerHTML = '';
    rightGrid.innerHTML = '';

    for (let i = 0; i < 4; i++) leftGrid.appendChild(buildSlot(album.photos[startIdx + i], i));
    for (let i = 4; i < 8; i++) rightGrid.appendChild(buildSlot(album.photos[startIdx + i], i));

    const pLeft = currentSpread * 2 + 1;
    const pRight = pLeft + 1;
    document.getElementById('leftPageNum').textContent = `Page ${pLeft}`;
    document.getElementById('rightPageNum').textContent = `Page ${pRight}`;
    document.getElementById('spreadStatusPill').textContent =
        `Pages ${String(pLeft).padStart(2,'0')}-${String(pRight).padStart(2,'0')} • ${album.photos.length} Photos`;

    const prevBtn = document.getElementById('prevPageBtn');
    const nextBtn = document.getElementById('nextPageBtn');
    if (prevBtn) prevBtn.disabled = currentSpread === 0;
    if (nextBtn) nextBtn.disabled = currentSpread >= totalSpreads - 1 && album.photos.length < (currentSpread + 1) * 8;

    renderStickersLayer('spreadStickersLayer', currentSpread);
}

function buildSlot(photo, idx) {
    const tilts = ['-2deg', '1.8deg', '-1.2deg', '2.1deg', '1.5deg', '-1.8deg', '2deg', '-1deg'];
    if (!photo) {
        const empty = document.createElement('button');
        empty.onclick = () => openCameraModal('photo');
        empty.className = 'border-2 border-dashed border-black/15 rounded-xl flex flex-col items-center justify-center text-stone-400 hover:border-rose-300 hover:text-rose-400 hover:bg-rose-50/40 transition min-h-[140px]';
        empty.innerHTML = '<span class="text-xl mb-1">+</span><span class="text-[10px] font-medium">Add Photo</span>';
        return empty;
    }

    const card = document.createElement('div');
    card.className = 'polaroid cursor-pointer flex flex-col';
    card.style.transform = `rotate(${tilts[idx % tilts.length]})`;
    card.onclick = () => openPhotoDetailModal(photo.id);
    card.innerHTML = `
        <div class="washi-tape"></div>
        <div class="aspect-square bg-stone-100 overflow-hidden rounded-sm">
            <img src="${photo.dataUrl}" alt="Memory" class="w-full h-full object-cover">
        </div>
        <p class="font-handwriting text-center text-base text-stone-700 mt-1.5 truncate px-1">${escapeHtml(photo.comment || 'add a note...')}</p>
    `;
    return card;
}

function toggleBook() {
    isBookOpen = !isBookOpen;
    updateBookVisibility();
}

function changeSpread(delta) {
    const album = getActiveAlbum();
    const maxSpread = Math.ceil(album.photos.length / 8);
    currentSpread = Math.max(0, Math.min(maxSpread, currentSpread + delta));
    renderCurrentSpread();
}

// ========================
// Website Themes
// ========================
function openThemeModal() {
    const container = document.getElementById('themeSwatches');
    container.innerHTML = '';
    SITE_THEMES.forEach(t => {
        const btn = document.createElement('button');
        const active = activeSiteTheme === t.id;
        btn.onclick = () => applySiteTheme(t.id, true);
        btn.className = `theme-swatch p-3 rounded-2xl border-2 text-left transition ${active ? 'border-rose-400 ring-2 ring-rose-200' : 'border-stone-200 hover:border-stone-300'}`;
        btn.setAttribute('aria-pressed', String(active));
        btn.setAttribute('aria-label', `${t.name}${active ? ', current theme' : ''}`);
        btn.innerHTML = `
            <div class="theme-swatch-preview h-12 rounded-xl mb-2 border border-black/10 flex items-center justify-center text-xl" style="background:${t.swatch}" aria-hidden="true">${t.motif}</div>
            <div class="text-xs font-semibold text-stone-800">${t.name}</div>
        `;
        container.appendChild(btn);
    });
    document.getElementById('themeModal').classList.remove('hidden');
}

function applySiteTheme(themeId, save = true) {
    SITE_THEMES.forEach(t => document.body.classList.remove(t.id));
    document.body.classList.add(themeId);
    activeSiteTheme = themeId;
    if (save) {
        persistAll();
        showToast('Website theme updated!');
        openThemeModal();
    }
}

// ========================
// Cover Customizer (11 Styles)
// ========================
function openCoverPickerModal() {
    const album = getActiveAlbum();
    document.getElementById('coverTitleInput').value = album.title;
    document.getElementById('coverSubtitleInput').value = album.subtitle;
    const grid = document.getElementById('coverSwatches');
    grid.innerHTML = '';
    COVER_STYLES.forEach(s => {
        const btn = document.createElement('button');
        const active = album.coverStyle === s.id;
        btn.onclick = () => {
            album.coverStyle = s.id;
            persistAll();
            renderCover();
            openCoverPickerModal();
        };
        btn.className = `p-2 rounded-xl border-2 transition ${active ? 'border-rose-400 ring-2 ring-rose-200' : 'border-stone-200'}`;
        btn.innerHTML = `<div class="${s.id} h-14 rounded-lg border border-black/10 mb-1"></div><span class="text-[10px] font-medium text-stone-700">${s.name}</span>`;
        grid.appendChild(btn);
    });
    document.getElementById('coverPickerModal').classList.remove('hidden');
}

function updateCoverMeta() {
    const album = getActiveAlbum();
    album.title = document.getElementById('coverTitleInput').value || 'Cherish Diary';
    album.subtitle = document.getElementById('coverSubtitleInput').value || '';
    persistAll();
    renderCover();
}

function handleCoverFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
        getActiveAlbum().coverPhoto = ev.target.result;
        persistAll();
        renderCover();
        showToast('Cover photo updated!');
    };
    reader.readAsDataURL(file);
}

function removeCoverPhoto() {
    getActiveAlbum().coverPhoto = null;
    persistAll();
    renderCover();
    showToast('Cover photo removed');
}

// ========================
// Camera & Photo Capture
// ========================
async function openCameraModal(target = 'photo') {
    cameraTarget = target;
    capturedDataUrl = null;
    document.getElementById('cameraModalTitle').textContent = target === 'cover' ? '📸 Snap Cover Photo' : '📸 Snap a Memory';
    document.getElementById('cameraCaptionInput').value = '';
    document.getElementById('cameraCaptionInput').classList.toggle('hidden', target === 'cover');
    document.getElementById('cameraVideo').classList.remove('hidden');
    document.getElementById('cameraCanvas').classList.add('hidden');
    document.getElementById('snapBtn').classList.remove('hidden');
    document.getElementById('retakeBtn').classList.add('hidden');
    document.getElementById('savePhotoBtn').classList.add('hidden');
    document.getElementById('cameraErrorMsg').classList.add('hidden');
    document.getElementById('cameraModal').classList.remove('hidden');

    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        document.getElementById('cameraVideo').srcObject = cameraStream;
    } catch {
        document.getElementById('cameraVideo').classList.add('hidden');
        document.getElementById('cameraErrorMsg').classList.remove('hidden');
    }
}

function closeCameraModal() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(t => t.stop());
        cameraStream = null;
    }
    document.getElementById('cameraModal').classList.add('hidden');
}

function takeSnapshot() {
    const video = document.getElementById('cameraVideo');
    const canvas = document.getElementById('cameraCanvas');
    if (!video.videoWidth) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    capturedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
    video.classList.add('hidden');
    canvas.classList.remove('hidden');
    document.getElementById('snapBtn').classList.add('hidden');
    document.getElementById('retakeBtn').classList.remove('hidden');
    document.getElementById('savePhotoBtn').classList.remove('hidden');
    playShutterSound();
}

function retakePhoto() {
    capturedDataUrl = null;
    document.getElementById('cameraVideo').classList.remove('hidden');
    document.getElementById('cameraCanvas').classList.add('hidden');
    document.getElementById('snapBtn').classList.remove('hidden');
    document.getElementById('retakeBtn').classList.add('hidden');
    document.getElementById('savePhotoBtn').classList.add('hidden');
}

function handleModalFileFallback(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
        capturedDataUrl = ev.target.result;
        saveCapturedPhoto();
    };
    reader.readAsDataURL(file);
}

function saveCapturedPhoto() {
    if (!capturedDataUrl) return;
    const album = getActiveAlbum();
    if (cameraTarget === 'cover') {
        album.coverPhoto = capturedDataUrl;
    } else {
        const comment = document.getElementById('cameraCaptionInput').value.trim();
        album.photos.push({ id: 'ph_' + Date.now(), dataUrl: capturedDataUrl, comment });
        currentSpread = Math.floor((album.photos.length - 1) / 8);
        isBookOpen = true;
    }
    persistAll();
    closeCameraModal();
    renderAll();
    showToast(cameraTarget === 'cover' ? 'Cover photo saved!' : 'Photo added to diary!');
}

// ========================
// Photo Detail & Comments
// ========================
function openPhotoDetailModal(photoId) {
    const photo = getActiveAlbum().photos.find(p => p.id === photoId);
    if (!photo) return;
    activePhotoId = photoId;
    document.getElementById('detailPhotoImg').src = photo.dataUrl;
    document.getElementById('detailCommentInput').value = photo.comment || '';
    document.getElementById('photoDetailModal').classList.remove('hidden');
}

function savePhotoDetail() {
    const photo = getActiveAlbum().photos.find(p => p.id === activePhotoId);
    if (!photo) return;
    photo.comment = document.getElementById('detailCommentInput').value.trim();
    persistAll();
    renderCurrentSpread();
    closeModal('photoDetailModal');
    showToast('Comment saved!');
}

function setActivePhotoAsCover() {
    const album = getActiveAlbum();
    const photo = album.photos.find(p => p.id === activePhotoId);
    if (!photo) return;
    album.coverPhoto = photo.dataUrl;
    persistAll();
    renderCover();
    closeModal('photoDetailModal');
    showToast('Set as cover photo!');
}

function deleteActivePhoto() {
    const album = getActiveAlbum();
    album.photos = album.photos.filter(p => p.id !== activePhotoId);
    persistAll();
    renderCurrentSpread();
    closeModal('photoDetailModal');
    showToast('Photo removed');
}

// ========================
// Draggable Stickers
// ========================
function toggleStickerDrawer() {
    const drawer = document.getElementById('stickerDrawer');
    drawer.classList.toggle('hidden');
    if (!drawer.classList.contains('hidden')) renderStickerDrawer();
}

function renderStickerDrawer() {
    const tabs = document.getElementById('stickerTabs');
    tabs.innerHTML = '';
    STICKER_CATEGORIES.forEach(cat => {
        const b = document.createElement('button');
        b.textContent = cat.label;
        b.onclick = () => { activeStickerCat = cat.id; renderStickerDrawer(); };
        b.className = `px-2.5 py-1 rounded-full text-[11px] font-medium transition ${activeStickerCat === cat.id ? 'bg-rose-200 text-stone-900' : 'bg-stone-100 text-stone-600'}`;
        tabs.appendChild(b);
    });

    const catObj = STICKER_CATEGORIES.find(c => c.id === activeStickerCat);
    const grid = document.getElementById('stickerGrid');
    grid.innerHTML = '';
    catObj.items.forEach(item => {
        const btn = document.createElement('button');
        const isWord = item.length > 2;
        btn.textContent = item;
        btn.onclick = () => addSticker(item);
        btn.className = isWord
            ? 'col-span-2 px-2 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-stone-800 text-[11px] font-semibold'
            : 'p-1.5 rounded-xl hover:bg-rose-50 text-2xl transition';
        grid.appendChild(btn);
    });
}

function addSticker(text) {
    const album = getActiveAlbum();
    const target = isBookOpen ? currentSpread : 'cover';
    album.stickers.push({ id: 'stk_' + Date.now(), text, target, x: 40 + Math.random() * 20, y: 35 + Math.random() * 20 });
    persistAll();
    renderAll();
}

function renderStickersLayer(layerId, target) {
    const layer = document.getElementById(layerId);
    if (!layer) return;
    layer.innerHTML = '';
    const album = getActiveAlbum();
    album.stickers.filter(s => s.target === target).forEach(s => {
        const el = document.createElement('div');
        const isWord = s.text.length > 2;
        el.className = 'placed-sticker' + (isWord ? ' px-2.5 py-0.5 rounded-full bg-amber-100 text-stone-800 text-xs font-bold shadow' : '');
        el.style.left = `${s.x}%`;
        el.style.top = `${s.y}%`;
        el.textContent = s.text;

        const del = document.createElement('button');
        del.className = 'delete-sticker-btn';
        del.textContent = '×';
        del.onclick = e => {
            e.stopPropagation();
            album.stickers = album.stickers.filter(k => k.id !== s.id);
            persistAll();
            renderAll();
        };
        el.appendChild(del);

        // Drag logic
        el.onpointerdown = e => {
            if (e.target === del) return;
            e.stopPropagation();
            const rect = layer.getBoundingClientRect();
            const move = ev => {
                s.x = Math.max(2, Math.min(92, ((ev.clientX - rect.left) / rect.width) * 100));
                s.y = Math.max(2, Math.min(92, ((ev.clientY - rect.top) / rect.height) * 100));
                el.style.left = `${s.x}%`;
                el.style.top = `${s.y}%`;
            };
            const up = () => {
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', up);
                persistAll();
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
        };
        layer.appendChild(el);
    });
}

// ========================
// Albums Management
// ========================
function openAlbumsModal() {
    const list = document.getElementById('albumsList');
    list.innerHTML = '';
    albums.forEach(alb => {
        const row = document.createElement('div');
        row.className = `flex items-center justify-between p-3 rounded-2xl border ${alb.id === activeAlbumId ? 'border-rose-300 bg-rose-50/50' : 'border-stone-200'}`;
        row.innerHTML = `
            <button onclick="switchAlbum('${alb.id}')" class="text-left flex-1">
                <div class="font-semibold text-sm text-stone-800">${escapeHtml(alb.title)}</div>
                <div class="text-[11px] text-stone-500">${alb.photos.length} photos</div>
            </button>
            ${albums.length > 1 ? `<button onclick="deleteAlbum('${alb.id}')" class="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded-lg">Delete</button>` : ''}
        `;
        list.appendChild(row);
    });
    document.getElementById('albumsModal').classList.remove('hidden');
}

function createNewAlbum() {
    const input = document.getElementById('newAlbumTitleInput');
    const title = input.value.trim() || 'New Diary';
    const alb = createAlbumObject(title, 'Memories');
    albums.push(alb);
    activeAlbumId = alb.id;
    currentSpread = 0;
    isBookOpen = false;
    input.value = '';
    persistAll();
    renderAll();
    openAlbumsModal();
    showToast(`Created "${title}"!`);
}

function switchAlbum(id) {
    activeAlbumId = id;
    currentSpread = 0;
    persistAll();
    renderAll();
    closeModal('albumsModal');
}

function deleteAlbum(id) {
    if (albums.length <= 1) return;
    albums = albums.filter(a => a.id !== id);
    if (activeAlbumId === id) activeAlbumId = albums[0].id;
    persistAll();
    renderAll();
    openAlbumsModal();
}

// ========================
// Backup (.json) & 3D HTML Export
// ========================
function openBackupModal() { document.getElementById('backupModal').classList.remove('hidden'); }

function exportBackupJSON() {
    const blob = new Blob([JSON.stringify({ albums, activeSiteTheme }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cherish-diary-backup-${Date.now()}.json`;
    a.click();
    showToast('Backup JSON downloaded!');
}

function importBackupJSON(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
        try {
            const data = JSON.parse(ev.target.result);
            if (Array.isArray(data.albums) && data.albums.length) {
                albums = data.albums;
                activeAlbumId = albums[0].id;
                if (data.activeSiteTheme) applySiteTheme(data.activeSiteTheme, false);
                persistAll();
                renderAll();
                closeModal('backupModal');
                showToast('Backup restored successfully!');
            }
        } catch {
            showToast('Invalid backup file');
        }
    };
    reader.readAsText(file);
}

function download3DFlipbookHTML() {
    const album = getActiveAlbum();
    const safeTitle = escapeHtml(album.title);
    const payload = JSON.stringify(album).replace(/</g, '\\u003c');
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>${safeTitle} • 3D Diary</title><style>body{font-family:Georgia,serif;background:#FCF7F0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;color:#4a3b34}.book{background:#fffcf8;border-radius:16px;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.15);max-width:760px;width:92%;text-align:center}.grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:16px}.card{background:#fff;padding:8px 8px 18px;border-radius:4px;box-shadow:0 4px 12px rgba(0,0,0,.1)}.card img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:2px}.controls{margin-top:18px;display:flex;gap:12px;justify-content:center}button{padding:8px 18px;border-radius:999px;border:none;background:#e8cacd;color:#3e332e;font-weight:600;cursor:pointer}</style></head><body><div class="book" id="app"></div><div class="controls"><button onclick="nav(-1)">‹ Prev</button><button onclick="nav(1)">Next ›</button></div><script>const album=${payload};let idx=-1;function render(){const app=document.getElementById('app');if(idx===-1){app.innerHTML='<h1>'+album.title+'</h1><p>'+album.subtitle+'</p>'+(album.coverPhoto?'<img src="'+album.coverPhoto+'" style="max-width:260px;border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.15)">':'')+'<p style="margin-top:12px;font-size:13px;opacity:.7">Click Next to open diary</p>';return}const slice=album.photos.slice(idx*4,idx*4+4);app.innerHTML='<h3>Page '+(idx+1)+'</h3><div class="grid">'+slice.map(p=>'<div class="card"><img src="'+p.dataUrl+'"><div style="margin-top:6px;font-style:italic;font-size:13px">'+(p.comment||'')+'</div></div>').join('')+'</div>'}function nav(d){const max=Math.max(0,Math.ceil(album.photos.length/4)-1);idx=Math.max(-1,Math.min(max,idx+d));render()}render();<\/script></body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${album.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-3d-diary.html`;
    a.click();
    showToast('3D Flipbook downloaded!');
}

// ========================
// Audio & Utilities
// ========================
function playShutterSound() {
    try {
        const synth = new Tone.MembraneSynth().toDestination();
        synth.triggerAttackRelease('C2', '32n');
    } catch {}
}

async function toggleLullaby() {
    const btn = document.getElementById('lullabyBtn');
    if (lullabyOn) {
        if (lullabyLoop) lullabyLoop.stop();
        Tone.Transport.stop();
        lullabyOn = false;
        btn.textContent = '🎵 Lullaby (Off)';
    } else {
        await Tone.start();
        const synth = new Tone.PolySynth(Tone.Synth, { volume: -14 }).toDestination();
        const notes = ['C5', 'E5', 'G5', 'B4', 'A4', 'C5', 'E5', 'G4'];
        let step = 0;
        lullabyLoop = new Tone.Loop(time => {
            synth.triggerAttackRelease(notes[step % notes.length], '4n', time);
            step++;
        }, '2n').start(0);
        Tone.Transport.start();
        lullabyOn = true;
        btn.textContent = '🎵 Lullaby (On)';
    }
}

function closeModal(id) { document.getElementById(id).classList.add('hidden'); }
function escapeHtml(str) { return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add('hidden'), 2400);
}