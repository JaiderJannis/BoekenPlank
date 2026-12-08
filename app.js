import React, { useState, useEffect, useRef } from 'https://esm.sh/react@18.2.0';
import { createRoot } from 'https://esm.sh/react-dom@18.2.0/client';
import { 
    BookOpen, Plus, Library, Flame, Settings, Share2, 
    CheckCircle2, X, Trash2, Edit3, Camera, Search, Book, 
    BarChart, AlertCircle, Check, Info, LogOut, Users, Shield, ArrowLeftRight,
    Menu, History, Calendar, ChevronLeft, ChevronRight, CalendarDays, UserX, Save,
    ArrowUp, ArrowDown, Star, BookmarkPlus, GripVertical, Move, Loader2,
    Quote, FileText, Send, UserCheck, UserMinus, Clock, ChevronDown, ChevronUp, Tag,
    Headphones, Tablet, Play, Square, Upload, FileUp, Filter, Copy, SendToBack, Bell, BellRing, Sun, Moon, Activity,
    ScanLine, ScanBarcode, Flashlight, ImagePlus, Target, Trophy, BarChart3, Sparkles, RefreshCw,
    ScanSearch, Layers, WifiOff, CalendarPlus, MessageCircle, Heart, UserPlus, CircleSlash, RotateCcw, ThumbsUp, Hourglass
} from 'https://esm.sh/lucide-react@0.292.0';

import Papa from 'https://esm.sh/papaparse@5.4.1';

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged, signOut, GoogleAuthProvider, signInWithPopup } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import { getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, addDoc as fsAddDoc, updateDoc, deleteDoc, setDoc as fsSetDoc, getDocs, arrayUnion, arrayRemove, query, orderBy, limit, where, increment } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const firebaseConfig = {
    apiKey: "AIzaSyCVlFFp4QiianYl27RSGKjkA0HDzUyu1Q4",
    authDomain: "boekenplank-5a410.firebaseapp.com",
    projectId: "boekenplank-5a410",
    storageBucket: "boekenplank-5a410.firebasestorage.app",
    messagingSenderId: "608659427714",
    appId: "1:608659427714:web:7f002b18277117489c3f9b"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Offline: de database bewaart een kopie op je toestel. Wijzigingen zonder internet
// worden bewaard en automatisch doorgestuurd zodra je weer online bent.
let db;
try {
    db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
    console.warn('Offline-opslag niet beschikbaar, gewone modus', e);
    db = getFirestore(app);
}
const appId = typeof window.__app_id !== 'undefined' ? window.__app_id : 'boeken-app-pro';

const isYesterday = (d) => { if (!d) return false; const date = new Date(d); const y = new Date(); y.setDate(y.getDate() - 1); return date.toDateString() === y.toDateString(); };
const isToday = (d) => { if (!d) return false; return new Date(d).toDateString() === new Date().toDateString(); };
const toDateString = (dateObj) => {
    const d = new Date(dateObj);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// FIX: toISOString() geeft de UTC-datum. In België was het tussen 00:00 en 01:00/02:00
// dan nog "gisteren", waardoor leessessies op de verkeerde dag kwamen en de streak brak.
const getTodayString = () => toDateString(new Date());

const APP_ICON = 'apple-touch-icon.png';

// ---------- PROFIELEN (bv. voor kinderen) ----------
// Alle profielen van één account delen dezelfde database-map. Elk boek, schap, bibliotheek
// en leesdag van een extra profiel krijgt een 'profileId'. Het hoofdprofiel heeft er geen.
// addDoc/setDoc hieronder voegen dat label automatisch toe, zodat geen enkele functie
// het kan vergeten.
let CURRENT_PROFILE = 'main';
const setCurrentProfileGlobal = (id) => { CURRENT_PROFILE = id || 'main'; };
const PROFILE_COLLECTIONS = /^artifacts\/[^/]+\/users\/([^/]+)\/(books|shelves|libraries|readingLog)(\/|$)/;
const tagProfile = (ref, data) => {
    if (CURRENT_PROFILE === 'main' || !data || typeof data !== 'object' || 'profileId' in data) return data;
    const m = ref && typeof ref.path === 'string' ? ref.path.match(PROFILE_COLLECTIONS) : null;
    if (!m || !auth.currentUser || m[1] !== auth.currentUser.uid) return data;
    return { ...data, profileId: CURRENT_PROFILE };
};
const addDoc = (ref, data) => fsAddDoc(ref, tagProfile(ref, data));
const setDoc = (ref, data, options) => fsSetDoc(ref, tagProfile(ref, data), options);
const inProfile = (item, profile) => (item.profileId || 'main') === (profile || 'main');
const isMainProfileItem = (item) => !item.profileId;

// ---------- GOOGLE BOOKS ----------
// FIX: zonder sleutel deelt iedereen ter wereld één kleine limiet bij Google Books,
// waardoor je na 1-2 scans al "overbelast" (HTTP 429) kreeg.
// Met de API-sleutel van het eigen Firebase-project krijgt BoekenPlank een eigen limiet
// (standaard 1.000 opzoekingen per dag). Daarvoor moet de "Books API" aanstaan in Google Cloud.
// Werkt de sleutel (nog) niet, dan valt de app automatisch terug op zonder sleutel.
const GOOGLE_BOOKS_KEY = firebaseConfig.apiKey;
let googleKeyUsable = true;
const googleCache = new Map();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const googleBooks = async (query, maxResults = 3) => {
    const base = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=${maxResults}&printType=books`;
    if (googleCache.has(base)) return googleCache.get(base);
    const attempt = async (withKey) => {
        try { return await fetch(base + (withKey && GOOGLE_BOOKS_KEY ? `&key=${GOOGLE_BOOKS_KEY}` : '')); }
        catch (e) { return null; }
    };
    let res = await attempt(googleKeyUsable);
    if (res && googleKeyUsable && (res.status === 400 || res.status === 403)) {
        // Sleutel niet geldig voor de Books API (API niet aangezet of sleutel beperkt)
        console.warn('BoekenPlank: Books API staat niet aan voor deze sleutel. Zet hem aan in Google Cloud voor een eigen limiet.');
        googleKeyUsable = false;
        res = await attempt(false);
    }
    if (res && res.status === 429) { await sleep(1500); res = await attempt(googleKeyUsable); }
    if (!res) return null;
    if (res.status === 429) return { rateLimited: true };
    if (!res.ok) return null;
    try {
        const data = await res.json();
        googleCache.set(base, data);
        return data;
    } catch (e) { return null; }
};

// ---------- ISBN HULPFUNCTIES ----------
const cleanIsbn = (raw) => String(raw || '').toUpperCase().replace(/[^0-9X]/g, '');
const isValidIsbn13 = (s) => /^97[89]\d{10}$/.test(s) && s.split('').reduce((sum, d, i) => sum + parseInt(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
const isValidIsbn10 = (s) => /^\d{9}[\dX]$/.test(s) && s.split('').reduce((sum, d, i) => sum + (d === 'X' ? 10 : parseInt(d)) * (10 - i), 0) % 11 === 0;
const isbn10to13 = (s) => {
    const base = '978' + s.slice(0, 9);
    const sum = base.split('').reduce((acc, d, i) => acc + parseInt(d) * (i % 2 ? 3 : 1), 0);
    return base + ((10 - (sum % 10)) % 10);
};
// Geeft een geldig ISBN-13 terug, of null als het geen boek-barcode is
const normalizeIsbn = (raw) => {
    const s = cleanIsbn(raw);
    if (isValidIsbn13(s)) return s;
    if (isValidIsbn10(s)) return isbn10to13(s);
    return null;
};

// Laadt een afbeelding om te controleren of de kaft echt bestaat (en geen 1x1 placeholder is)
const checkImage = (url, timeout = 6000) => new Promise((resolve) => {
    if (!url) return resolve(false);
    const img = new Image();
    const timer = setTimeout(() => { img.src = ''; resolve(false); }, timeout);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 20 && img.naturalHeight > 20); };
    img.onerror = () => { clearTimeout(timer); resolve(false); };
    img.src = url;
});

const bestGoogleCover = (links) => {
    if (!links) return '';
    const url = links.extraLarge || links.large || links.medium || links.thumbnail || links.smallThumbnail || '';
    return url.replace('http:', 'https:').replace('&edge=curl', '');
};

const isbn13to10 = (s) => {
    if (!/^978\d{10}$/.test(s)) return null;
    const core = s.slice(3, 12);
    const sum = core.split('').reduce((acc, d, i) => acc + parseInt(d) * (10 - i), 0);
    const check = (11 - (sum % 11)) % 11;
    return core + (check === 10 ? 'X' : String(check));
};

const fetchJson = async (url) => {
    try {
        const res = await fetch(url);
        if (res.status === 429) return { rateLimited: true };
        if (!res.ok) return null;
        return await res.json();
    } catch (e) { return null; }
};

// Zoekt boekgegevens + kaft op basis van ISBN (Google Books + Open Library, tegelijk)
const lookupIsbn = async (isbn) => {
    const result = { isbn, title: '', author: '', totalPages: '', cover: '', tags: '', found: false, rateLimited: false };
    const coverCandidates = [];
    const isbn10 = isbn13to10(isbn);

    const matchesIsbn = (it) => (it.volumeInfo?.industryIdentifiers || []).some(id => cleanIsbn(id.identifier) === isbn || cleanIsbn(id.identifier) === isbn10);
    const googleQuery = async (q, mustMatch) => {
        const data = await googleBooks(q, 3);
        if (data && data.rateLimited) { result.rateLimited = true; return null; }
        const items = data?.items || [];
        const item = items.find(matchesIsbn) || (mustMatch ? null : items[0]);
        return item ? item.volumeInfo : null;
    };
    const openLibraryLookup = async () => {
        const keys = [isbn, isbn10].filter(Boolean).map(k => `ISBN:${k}`).join(',');
        const data = await fetchJson(`https://openlibrary.org/api/books?bibkeys=${keys}&format=json&jscmd=data`);
        return data ? (data[`ISBN:${isbn}`] || (isbn10 && data[`ISBN:${isbn10}`]) || null) : null;
    };

    // Eerst één verzoek per bron, tegelijk
    let [v, ol] = await Promise.all([googleQuery(`isbn:${isbn}`, false), openLibraryLookup()]);
    // Alleen als niemand het boek kent: nog twee extra pogingen bij Google
    if (!v && !ol && !result.rateLimited && isbn10) v = await googleQuery(`isbn:${isbn10}`, false);
    if (!v && !ol && !result.rateLimited) v = await googleQuery(isbn, true);

    if (v) {
        result.found = true;
        result.title = v.subtitle && v.title && v.title.length < 25 ? `${v.title}: ${v.subtitle}` : (v.title || '');
        result.author = (v.authors || []).join(', ');
        result.totalPages = v.pageCount || '';
        result.tags = (v.categories || []).join(', ');
        if (v.imageLinks) coverCandidates.push(bestGoogleCover(v.imageLinks));
    }
    if (ol) {
        result.found = true;
        if (!result.title) result.title = ol.title || '';
        if (!result.author) result.author = (ol.authors || []).map(a => a.name).join(', ');
        if (!result.totalPages) result.totalPages = ol.number_of_pages || '';
        if (!result.tags) result.tags = (ol.subjects || []).slice(0, 3).map(s => s.name).join(', ');
        if (ol.cover) coverCandidates.unshift(ol.cover.large || ol.cover.medium);
    }

    // Open Library heeft vaak een kaft op ISBN, ook als de metadata ontbreekt
    coverCandidates.push(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`);
    for (const url of coverCandidates.filter(Boolean)) {
        if (await checkImage(url)) { result.cover = url; break; }
    }
    // Wel gegevens maar geen kaft: zoek een kaft op titel + auteur
    if (!result.cover && result.title) result.cover = await lookupCoverByTitle(result.title, result.author, { skipGoogle: result.rateLimited });
    return result;
};

// Zoekt een kaft op basis van titel + auteur (voor boeken zonder ISBN)
const lookupCoverByTitle = async (title, author, { skipGoogle = false } = {}) => {
    const candidates = [];
    if (!skipGoogle) {
        const q = `intitle:${title}${author && author !== 'Onbekend' && author !== 'Onbekende Auteur' ? ` inauthor:${author}` : ''}`;
        const data = await googleBooks(q, 3);
        (data?.items || []).forEach(it => { if (it.volumeInfo?.imageLinks) candidates.push(bestGoogleCover(it.volumeInfo.imageLinks)); });
    }
    try {
        const res = await fetch(`https://openlibrary.org/search.json?title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ''}&limit=3&fields=cover_i`);
        if (res.ok) {
            const data = await res.json();
            (data.docs || []).forEach(d => { if (d.cover_i) candidates.push(`https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg`); });
        }
    } catch (e) {}
    for (const url of candidates) {
        if (await checkImage(url)) return url;
    }
    return '';
};

// Verkleint een foto (bv. van de camera) naar een kleine JPEG data-URL die in Firestore past
const resizeImageFile = (file, maxWidth = 480) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
            const scale = Math.min(1, maxWidth / img.width);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            let quality = 0.8;
            let dataUrl = canvas.toDataURL('image/jpeg', quality);
            while (dataUrl.length > 250000 && quality > 0.35) {
                quality -= 0.1;
                dataUrl = canvas.toDataURL('image/jpeg', quality);
            }
            resolve(dataUrl);
        };
        img.src = reader.result;
    };
    reader.readAsDataURL(file);
});

// Kaften die als foto (data-URL) zijn opgeslagen kopiëren we niet naar elk logboek-item
const coverForLog = (cover) => (cover && !String(cover).startsWith('data:')) ? cover : null;

// FIX: new Notification() werkt niet op Android/iOS. Via de service worker wel.
const sendNotification = async (title, body) => {
    try {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
        if (reg && reg.showNotification) { await reg.showNotification(title, { body, icon: APP_ICON, badge: APP_ICON }); return; }
        new Notification(title, { body, icon: APP_ICON });
    } catch (e) { console.warn('Notificatie mislukt', e); }
};

// Bepaalt of/wanneer een boek is uitgelezen bij een nieuwe voortgang
const progressFields = (book, newPages) => {
    const total = parseInt(book.totalPages) || 0;
    const fields = { pagesRead: newPages };
    if (total > 0 && newPages >= total && !book.finishedAt) fields.finishedAt = new Date().toISOString();
    if (total > 0 && newPages < total && book.finishedAt) fields.finishedAt = null;
    return fields;
};

// ---------- ISBN SCANNER ----------
// Eigen scanner op het volle camerabeeld.
// FIX: html5-qrcode verkleinde het beeld eerst tot ~280px breed (de grootte van het kader op het scherm);
// daardoor liepen de dunne streepjes van een ISBN-barcode in elkaar over en werd er bijna nooit iets herkend.
// Nu: de ingebouwde BarcodeDetector van de telefoon (Android/Chrome), anders ZXing op volle resolutie (iPhone).
const BARCODE_FORMATS_NATIVE = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

const createZxingEngine = () => {
    const Z = window.ZXing;
    if (!Z) return null;
    const hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    const reader = new Z.MultiFormatReader();
    reader.setHints(hints);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return async (video) => {
        const vw = video.videoWidth, vh = video.videoHeight;
        // Middenstrook van het beeld op (bijna) volle resolutie
        const cw = Math.round(vw * 0.9);
        const ch = Math.round(Math.min(vh * 0.45, vw * 0.6));
        const scale = Math.min(1, 1600 / cw);
        canvas.width = Math.round(cw * scale);
        canvas.height = Math.round(ch * scale);
        ctx.drawImage(video, (vw - cw) / 2, (vh - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
        try {
            const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
            return [reader.decodeWithState(bitmap).getText()];
        } catch (e) {
            return [];
        } finally {
            reader.reset();
        }
    };
};

const createBarcodeEngine = async () => {
    const zxing = createZxingEngine();
    let native = null;
    if ('BarcodeDetector' in window) {
        try {
            const supported = await window.BarcodeDetector.getSupportedFormats();
            const formats = BARCODE_FORMATS_NATIVE.filter(f => supported.includes(f));
            if (formats.includes('ean_13')) {
                const detector = new window.BarcodeDetector({ formats });
                native = async (video) => (await detector.detect(video)).map(c => c.rawValue);
            }
        } catch (e) { console.warn('BarcodeDetector niet bruikbaar', e); }
    }
    if (!native && !zxing) return null;
    if (!native) return { name: 'zxing', detect: zxing };
    if (!zxing) return { name: 'native', detect: native };
    // Beide beschikbaar: de ingebouwde lezer elke keer, ZXing om de 4 beurten als reserve
    let n = 0;
    return {
        name: 'native',
        detect: async (video) => {
            const found = await native(video).catch(() => []);
            if (found.length || (n++ % 4) !== 0) return found;
            return zxing(video);
        },
    };
};

function IsbnScanner({ onDetected, onClose }) {
    const [error, setError] = useState('');
    const [hint, setHint] = useState('Houd de streepjescode achterop het boek in het kader, ongeveer 15 cm van de camera.');
    const [manualIsbn, setManualIsbn] = useState('');
    const [torchOn, setTorchOn] = useState(false);
    const [torchAvailable, setTorchAvailable] = useState(false);
    const [starting, setStarting] = useState(true);
    const videoRef = useRef(null);
    const trackRef = useRef(null);
    const handledRef = useRef(false);

    useEffect(() => {
        let stopped = false;
        let stream = null;
        let timer = null;

        const finish = (isbn) => {
            if (handledRef.current) return;
            handledRef.current = true;
            if (navigator.vibrate) navigator.vibrate(120);
            onDetected(isbn);
        };

        const run = async () => {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                setError('Je browser geeft geen toegang tot de camera. Open de app via https, of typ het ISBN hieronder.');
                setStarting(false);
                return;
            }
            const engine = await createBarcodeEngine();
            if (!engine) {
                setError('De scanner kon niet geladen worden. Controleer je internetverbinding, of typ het ISBN hieronder.');
                setStarting(false);
                return;
            }
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
                });
            } catch (err) {
                console.warn(err);
                const msg = String((err && (err.name || err.message)) || err);
                if (/NotAllowed|Permission|Security/i.test(msg)) setError('Geen toegang tot de camera. Sta cameratoegang toe voor deze site in je browserinstellingen, of typ het ISBN hieronder.');
                else if (/NotFound|Overconstrained/i.test(msg)) setError('Geen camera gevonden op dit toestel. Typ het ISBN hieronder.');
                else if (/NotReadable|TrackStart/i.test(msg)) setError('De camera wordt al door een andere app gebruikt. Sluit die app en probeer opnieuw.');
                else setError('De camera kon niet gestart worden. Typ het ISBN hieronder.');
                setStarting(false);
                return;
            }
            if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }

            const video = videoRef.current;
            video.srcObject = stream;
            try { await video.play(); } catch (e) {}
            setStarting(false);

            const track = stream.getVideoTracks()[0];
            trackRef.current = track;
            try {
                const caps = track.getCapabilities ? track.getCapabilities() : {};
                if (caps.torch) setTorchAvailable(true);
                if (caps.focusMode && caps.focusMode.includes('continuous')) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });
            } catch (e) {}

            let lastWrong = '';
            const tick = async () => {
                if (stopped || handledRef.current) return;
                if (video.readyState >= 2 && video.videoWidth > 0) {
                    let codes = [];
                    try { codes = await engine.detect(video); } catch (e) {}
                    for (const code of codes) {
                        const isbn = normalizeIsbn(code);
                        if (isbn) { finish(isbn); return; }
                        if (code && code !== lastWrong) { lastWrong = code; setHint(`Code ${code} is geen ISBN. Zoek de barcode die met 978 of 979 begint.`); }
                    }
                }
                timer = setTimeout(tick, engine.name === 'native' ? 100 : 150);
            };
            tick();
        };
        run();

        return () => {
            stopped = true;
            clearTimeout(timer);
            if (stream) stream.getTracks().forEach(t => t.stop());
        };
    }, []);

    const toggleTorch = async () => {
        try {
            await trackRef.current.applyConstraints({ advanced: [{ torch: !torchOn }] });
            setTorchOn(!torchOn);
        } catch (e) { setTorchAvailable(false); }
    };

    const submitManual = (e) => {
        e.preventDefault();
        const isbn = normalizeIsbn(manualIsbn);
        if (!isbn) { setHint('Dat is geen geldig ISBN (10 of 13 cijfers). Controleer het nummer.'); return; }
        handledRef.current = true;
        onDetected(isbn);
    };

    return (
        <div className="fixed inset-0 bg-black/90 flex items-center justify-center p-3 z-[150] backdrop-blur-sm">
            <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[95dvh]">
                <div className="flex justify-between items-center p-4 border-b border-stone-100 bg-stone-50">
                    <h3 className="text-lg font-black text-stone-800 flex items-center gap-2"><ScanLine size={20} className="text-amber-500"/> ISBN scannen</h3>
                    <button onClick={onClose} className="text-stone-400 hover:text-stone-700 bg-white p-1.5 rounded-full shadow-sm" aria-label="Sluiten"><X size={20} /></button>
                </div>
                <div className="p-4 overflow-y-auto">
                    {!error ? (
                        <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3]">
                            <video ref={videoRef} id="isbn-video" playsInline muted autoPlay className="absolute inset-0 w-full h-full object-cover"></video>
                            {/* Kader: de strook waarin gezocht wordt */}
                            <div className="absolute inset-x-[5%] top-1/2 -translate-y-1/2 h-[45%] pointer-events-none rounded-lg" style={{ boxShadow: '0 0 0 9999px rgba(0,0,0,.45)' }}>
                                <span className="absolute -left-0.5 -top-0.5 w-6 h-6 border-l-4 border-t-4 border-amber-400 rounded-tl-lg"></span>
                                <span className="absolute -right-0.5 -top-0.5 w-6 h-6 border-r-4 border-t-4 border-amber-400 rounded-tr-lg"></span>
                                <span className="absolute -left-0.5 -bottom-0.5 w-6 h-6 border-l-4 border-b-4 border-amber-400 rounded-bl-lg"></span>
                                <span className="absolute -right-0.5 -bottom-0.5 w-6 h-6 border-r-4 border-b-4 border-amber-400 rounded-br-lg"></span>
                                <div className="scan-line"></div>
                            </div>
                            {starting && <div className="absolute inset-0 flex items-center justify-center text-white/80 text-sm font-bold gap-2"><Loader2 size={18} className="animate-spin"/> Camera starten...</div>}
                            {torchAvailable && (
                                <button onClick={toggleTorch} className={`absolute bottom-3 right-3 p-2.5 rounded-full shadow-lg ${torchOn ? 'bg-amber-400 text-stone-900' : 'bg-black/60 text-white'}`} aria-label="Zaklamp"><Flashlight size={20}/></button>
                            )}
                        </div>
                    ) : (
                        <div className="bg-red-50 border border-red-200 text-red-700 text-sm font-bold rounded-2xl p-4 flex gap-3"><AlertCircle size={20} className="flex-shrink-0"/> {error}</div>
                    )}
                    <p className="text-xs text-stone-500 font-medium text-center mt-3" role="status">{hint}</p>

                    <form onSubmit={submitManual} className="mt-4 pt-4 border-t border-stone-100">
                        <label className="block text-xs font-bold text-stone-700 mb-1" htmlFor="manual-isbn">Of typ het ISBN</label>
                        <div className="flex gap-2">
                            <input id="manual-isbn" inputMode="numeric" value={manualIsbn} onChange={e => setManualIsbn(e.target.value)} placeholder="978..." className="flex-1 border-2 border-stone-200 rounded-xl px-3 py-2 bg-stone-50 focus:bg-white focus:border-amber-400 outline-none font-mono text-sm" />
                            <button type="submit" className="bg-stone-800 text-white px-4 py-2 rounded-xl font-bold text-sm">Zoek</button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    );
}

// Knop om met de camera een foto van de kaft te maken (of een afbeelding te kiezen)
function CoverPhotoButton({ onCover, label = 'Foto van kaft' }) {
    const inputRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const handleFile = async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = null;
        if (!file) return;
        setBusy(true);
        try { onCover(await resizeImageFile(file)); }
        catch (err) { console.error(err); }
        setBusy(false);
    };
    return (
        <>
            <input ref={inputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
            <button type="button" onClick={() => inputRef.current.click()} disabled={busy} className="text-[10px] bg-stone-100 text-stone-700 hover:bg-stone-200 px-2 py-1.5 rounded-md border border-stone-200 font-bold flex items-center gap-1 transition-colors shadow-sm disabled:opacity-50">
                {busy ? <Loader2 size={12} className="animate-spin"/> : <ImagePlus size={12}/>} {label}
            </button>
        </>
    );
}

const SHELF_COLORS = [
    'bg-black', 'bg-stone-900', 'bg-zinc-900', 'bg-slate-900',
    'bg-slate-500', 'bg-zinc-500', 'bg-stone-500', 'bg-gray-500',
    'bg-slate-300', 'bg-zinc-300', 'bg-stone-300', 'bg-gray-200', 'bg-white',
    'bg-orange-900', 'bg-amber-900', 'bg-yellow-900', 'bg-stone-700', 'bg-stone-800', 'bg-orange-800',
    'bg-red-200', 'bg-orange-200', 'bg-amber-200', 'bg-yellow-200', 
    'bg-lime-200', 'bg-green-200', 'bg-emerald-200', 'bg-teal-200', 
    'bg-cyan-200', 'bg-sky-200', 'bg-blue-200', 'bg-indigo-200', 
    'bg-violet-200', 'bg-purple-200', 'bg-fuchsia-200', 'bg-pink-200', 'bg-rose-200',
    'bg-red-400', 'bg-red-500', 'bg-red-600',
    'bg-orange-400', 'bg-orange-500', 'bg-orange-600',
    'bg-amber-400', 'bg-amber-500', 'bg-amber-600',
    'bg-yellow-400', 'bg-yellow-500', 'bg-yellow-600',
    'bg-lime-400', 'bg-lime-500', 'bg-lime-600',
    'bg-green-400', 'bg-green-500', 'bg-green-600',
    'bg-emerald-400', 'bg-emerald-500', 'bg-emerald-600',
    'bg-teal-400', 'bg-teal-500', 'bg-teal-600',
    'bg-cyan-400', 'bg-cyan-500', 'bg-cyan-600',
    'bg-sky-400', 'bg-sky-500', 'bg-sky-600',
    'bg-blue-400', 'bg-blue-500', 'bg-blue-600',
    'bg-indigo-400', 'bg-indigo-500', 'bg-indigo-600',
    'bg-violet-400', 'bg-violet-500', 'bg-violet-600',
    'bg-purple-400', 'bg-purple-500', 'bg-purple-600',
    'bg-fuchsia-400', 'bg-fuchsia-500', 'bg-fuchsia-600',
    'bg-pink-400', 'bg-pink-500', 'bg-pink-600',
    'bg-rose-400', 'bg-rose-500', 'bg-rose-600'
];

const CHANGELOG = [
    { version: "13.2.0", date: "December 2026", changes: [
        "Nieuw: profielen voor kinderen, elk met een eigen kast, streak en badges binnen jouw account.",
        "Nieuw: Leesclubs. Lees samen hetzelfde boek, zie elkaars voortgang en praat erover zonder spoilers.",
        "Nieuw: Aanraders op basis van je favoriete auteurs en genres.",
        "Nieuw: quote van een foto. Fotografeer een pagina en de tekst wordt overgenomen.",
        "Nieuw: leestijd. De timer en 'Vandaag gelezen' tellen je minuten; zie je totaal in Statistieken.",
        "Nieuw: filteren op status, formaat en genre/tag.",
        "Nieuw: 'Vind dit boek' in de bib, bij Standaard Boekhandel of bol."
    ] },
    { version: "13.1.0", date: "December 2026", changes: [
        "Nieuw: 'Heb ik dit al?' Scan een boek in de winkel of bib en zie meteen of je het al hebt.",
        "Nieuw: een boek op 'Gestopt' zetten (met reden), en later toch verder lezen.",
        "Nieuw: herlezen. Elke leesbeurt en beoordeling wordt bewaard.",
        "Nieuw: werkt offline. Je kast blijft zichtbaar en wijzigingen worden later doorgestuurd.",
        "Nieuw: Reeksen-overzicht met ontbrekende delen en het volgende deel.",
        "Nieuw: 'Je hebt dit boek uit rond...' op basis van je leestempo.",
        "Nieuw: elke maand een nieuwe uitdaging (bij Badges).",
        "Nieuw: Vrienden. Volg lezers, zie wat ze lezen, reageer en zet hun boek op je wensenlijst.",
        "Nieuw: melding een dag voor je bibliotheekboek terug moet, en 'Zet in agenda'."
    ] },
    { version: "13.0.0", date: "December 2026", changes: [
        "Nieuw design: standaard donker, met amber en oranje als accent, zodat je kaften eruit springen.",
        "Nieuw lettertype (Manrope) en het oorspronkelijke amber-oranje logo is terug.",
        "Het lichte thema is weer de vertrouwde stijl; wisselen kan via je profielmenu.",
        "De boekenkast-weergave is verwijderd; de boekvormige kaften blijven."
    ] },
    { version: "12.1.2", date: "December 2026", changes: [
        "Fix: na 1-2 scans meldde Google Books al 'overbelast'. BoekenPlank gebruikt nu een eigen sleutel met een eigen limiet, doet maximaal één opzoeking per scan en onthoudt eerdere resultaten.",
        "Fix: titelsuggesties van Open Library werkten niet (verkeerd adres)."
    ] },
    { version: "12.1.1", date: "December 2026", changes: [
        "Boek opzoeken na het scannen is sneller (beide bronnen tegelijk) en vindt meer boeken: ook via ISBN-10 en als gewone zoekterm.",
        "Geen kaft bij het ISBN? Dan wordt er gezocht op titel en auteur.",
        "Duidelijke melding als Google Books tijdelijk overbelast is."
    ] },
    { version: "12.1.0", date: "December 2026", changes: [
        "Fix: ISBN-barcodes werden bijna nooit herkend. De scanner leest nu het volledige camerabeeld (ingebouwde barcodelezer op Android, ZXing op iPhone) en herkent een boek meestal binnen een halve seconde.",
        "Zaklamp en automatisch scherpstellen waar je toestel dat ondersteunt.",
        "Fix: meldingen onderaan het scherm stonden half buiten beeld."
    ] },
    { version: "12.0.0", date: "December 2026", changes: [
        "Volledig nieuw design: linnen papier, boekletter Literata, houten menu en flessengroen.",
        "Nieuw op gsm: tabbalk onderaan met een grote scanknop in het midden.",
        "Nieuw: boekenkast-weergave, je boeken als ruggen op houten planken.",
        "Nieuw: 'Nu aan het lezen' met snelknoppen om pagina's bij te tellen.",
        "Nieuw: 'Wat lees ik hierna?' kiest een ongelezen boek en toont het volgende deel in je reeksen.",
        "Nieuw: 19 badges om te verdienen, met een melding als je er een binnenhaalt.",
        "Nieuw: back-up downloaden en terugzetten, boeken exporteren als CSV.",
        "Nieuw: deel je jaaroverzicht als afbeelding.",
        "Donker thema is nu warm bruin in plaats van grijs."
    ] },
    { version: "11.0.0", date: "December 2026", changes: [
        "Nieuw: boeken inscannen via de ISBN-barcode met je camera (titel, auteur, pagina's én kaft worden automatisch ingevuld).",
        "Nieuw: foto van de kaft maken als er online geen kaft gevonden wordt.",
        "Nieuw: waarschuwing als je een boek toevoegt dat je al hebt.",
        "Nieuw: Statistieken-pagina met jaarlijks leesdoel, boeken per maand, langste streak en top-auteurs.",
        "Nieuw: ontbrekende kaften in één klik automatisch laten zoeken (Beheer).",
        "Nieuw: sorteren op voortgang en beoordeling.",
        "Fix: leessessies tussen middernacht en 1u/2u kwamen op de vorige dag terecht.",
        "Fix: als admin in 'Samenvoegen'-modus werden je eigen boeken/schappen bij de verkeerde gebruiker opgeslagen.",
        "Fix: notificaties werken nu ook op Android/iPhone via de service worker.",
        "Fix: stylesheet werd niet correct geladen."
    ] },
    { version: "10.1.0", date: "Oktober 2026", changes: ["Logboek trackt nu echt ELKE actie (verwijderen, bewerken, slepen, etc.)."] },
    { version: "10.0.0", date: "Oktober 2026", changes: ["Volledig Admin Systeem Logboek ingebouwd! (Krijg meldingen wanneer gebruikers iets doen).", "Extra veiligheid en stabiliteit."] },
    { version: "9.1.0", date: "Oktober 2026", changes: ["Systeem Admin knop verplaatst naar het profielmenu.", "Versiegeschiedenis menu netjes weggewerkt als klikbaar versienummer onder copyright."] }
];

function ReadingTimer({ book, onSave }) {
    const [seconds, setSeconds] = useState(0);
    const [isRunning, setIsRunning] = useState(false);
    const [endPage, setEndPage] = useState(book.pagesRead || 0);

    useEffect(() => {
        let interval;
        if (isRunning) {
            interval = setInterval(() => {
                setSeconds(prev => prev + 1);
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [isRunning]);

    const formatTime = (totalSeconds) => {
        const h = Math.floor(totalSeconds / 3600);
        const m = Math.floor((totalSeconds % 3600) / 60);
        const s = totalSeconds % 60;
        return `${h > 0 ? h + ':' : ''}${h > 0 && m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const unit = book.format === 'audio' ? 'minuut' : 'pagina';

    return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 bg-stone-50 rounded-2xl h-full border border-stone-200 shadow-inner">
            <div className="text-5xl sm:text-7xl font-black text-amber-500 mb-8 font-mono tracking-wider drop-shadow-sm">{formatTime(seconds)}</div>
            <div className="flex gap-4 mb-6">
                {!isRunning ? (
                    <button onClick={() => setIsRunning(true)} className="w-16 h-16 sm:w-20 sm:h-20 bg-stone-900 text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-105 transition-transform"><Play fill="currentColor" size={32}/></button>
                ) : (
                    <button onClick={() => setIsRunning(false)} className="w-16 h-16 sm:w-20 sm:h-20 bg-red-500 text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-105 transition-transform"><Square fill="currentColor" size={32}/></button>
                )}
            </div>
            
            {!isRunning && seconds > 0 && (
                <div className="w-full max-w-xs bg-white p-5 rounded-2xl shadow-xl border border-stone-200 text-center animate-fade-in mt-4">
                    <p className="font-bold text-stone-700 mb-3">Op welke {unit} ben je gestopt?</p>
                    <input type="number" value={endPage} onChange={e => setEndPage(e.target.value)} className="w-full text-3xl font-black text-center border-2 border-stone-200 rounded-xl py-3 mb-4 bg-stone-50 focus:bg-white outline-none focus:border-amber-400 transition-colors" />
                    <div className="flex gap-2">
                        <button onClick={() => {setSeconds(0); setIsRunning(false); setEndPage(book.pagesRead);}} className="flex-1 px-3 py-3 text-stone-500 font-bold hover:bg-stone-100 rounded-xl text-sm transition-colors">Wissen</button>
                        <button onClick={() => onSave(endPage, seconds)} className="flex-1 px-3 py-3 bg-amber-500 text-white font-bold rounded-xl shadow-md text-sm hover:bg-amber-600 transition-colors">Opslaan</button>
                    </div>
                </div>
            )}
        </div>
    );
}

function BoekenApp() {
    const [user, setUser] = useState(null);
    const [userData, setUserData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [profileForm, setProfileForm] = useState({ name: '', email: '' });
    const [allUsers, setAllUsers] = useState([]);
    const [dbError, setDbError] = useState(false);

    const [impersonatedUser, setImpersonatedUser] = useState(null);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
    const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
    
    // Essentiële variabele die bugs voorkomt
    const activeUserId = impersonatedUser ? impersonatedUser.uid : (user ? user.uid : null);

    const [currentProfile, setCurrentProfile] = useState('main');
    const statsDocId = currentProfile === 'main' ? 'stats' : `stats_${currentProfile}`;
    const [myBooks, setMyBooks] = useState([]);
    const [myShelves, setMyShelves] = useState([]);
    const [myLogs, setMyLogs] = useState([]);
    const [myLibraries, setMyLibraries] = useState([]);
    const [myStats, setMyStats] = useState({ currentStreak: 0, lastReadDate: null });

    const [impBooks, setImpBooks] = useState([]);
    const [impShelves, setImpShelves] = useState([]);
    const [impLogs, setImpLogs] = useState([]);
    const [impLibraries, setImpLibraries] = useState([]);

    const books = [...myBooks, ...impBooks];
    const shelves = [...myShelves, ...impShelves];
    const readingLogs = [...myLogs, ...impLogs];
    const allLibraries = [...myLibraries, ...impLibraries];
    const stats = myStats; 
    
    const [searchQuery, setSearchQuery] = useState('');
    const [sortOption, setSortOption] = useState('az'); 

    const [activeTab, setActiveTab] = useState('alle');
    const [expandedShelves, setExpandedShelves] = useState([]); 
    
    const [isBookModalOpen, setIsBookModalOpen] = useState(false);
    const [isShelfModalOpen, setIsShelfModalOpen] = useState(false);
    const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
    
    const [selectedBook, setSelectedBook] = useState(null); 
    const [bookModalTab, setBookModalTab] = useState('overzicht');
    const [isEditingBook, setIsEditingBook] = useState(false);
    const [editBookData, setEditBookData] = useState(null);
    const [newNote, setNewNote] = useState({ text: '', type: 'quote' });
    const [lendData, setLendData] = useState({ name: '', date: getTodayString() });
    const [quoteCard, setQuoteCard] = useState(null);

    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const toastTimerRef = useRef(null);
    const [apiLimitError, setApiLimitError] = useState(false); 

    const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, text: '', action: null });
    const [isDragMode, setIsDragMode] = useState(false);
    
    const [notificationsAllowed, setNotificationsAllowed] = useState(window.Notification && Notification.permission === 'granted');
    // Standaard donker. Nieuwe sleutel 'themeChoice': de oude 'theme' werd altijd op 'light' gezet.
    const [darkMode, setDarkMode] = useState(() => { try { return localStorage.getItem('themeChoice') !== 'light'; } catch (e) { return true; } });

    // Admin Logging State
    const [activityLogs, setActivityLogs] = useState([]);
    const initialLoadRef = useRef(true);

    useEffect(() => {
        if (darkMode) {
            document.documentElement.classList.add('dark');
            try { localStorage.setItem('themeChoice', 'dark'); } catch (e) {}
        } else {
            document.documentElement.classList.remove('dark');
            try { localStorage.setItem('themeChoice', 'light'); } catch (e) {}
        }
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', darkMode ? '#111216' : '#1c1917');
    }, [darkMode]);

    useEffect(() => {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.getRegistrations().catch(() => []).then(function(registrations) {
                for(let registration of registrations) {
                    if(registration.active && registration.active.scriptURL.includes('blob:')) {
                        registration.unregister();
                    }
                }
            });
            navigator.serviceWorker.register('./sw.js').then(reg => { try { reg.update(); } catch (e) {} }).catch(err => {
                console.warn('Geen sw.js bestand gevonden. iOS push notificaties werken mogelijk beperkt.', err);
            });
        }
    }, []);

    const myLogsByDate = myLogs.reduce((acc, log) => { 
        if (!acc[log.date]) acc[log.date] = []; 
        acc[log.date].push(log); 
        return acc; 
    }, {});
    const todayStr = getTodayString();
    const hasReadToday = !!myLogsByDate[todayStr];
    const overdueFriends = books.filter(b => b.lentTo && b.lentDate && (new Date() - new Date(b.lentDate)) / (1000 * 3600 * 24) > 30);
    const overdueLibrary = books.filter(b => b.isBorrowed && b.borrowedLibraryId && b.borrowedDueDate && new Date(b.borrowedDueDate) < new Date());
    const currentHour = new Date().getHours();
    const needsDailyReminder = !hasReadToday && currentHour >= 18;

    useEffect(() => {
        if (!notificationsAllowed) return;
        
        const lastNotified = localStorage.getItem('lastNotificationSent');
        if (lastNotified !== todayStr) {
            let notificationText = '';
            if (overdueLibrary.length > 0) notificationText += `Je hebt ${overdueLibrary.length} bibliotheekboeken die te laat zijn! `;
            if (needsDailyReminder) notificationText += `Vergeet niet je lees-sessie van vandaag te registreren!`;
            
            if (notificationText) {
                sendNotification("BoekenPlank Herinnering 📚", notificationText);
                localStorage.setItem('lastNotificationSent', todayStr);
            }
        }
    }, [books, needsDailyReminder, notificationsAllowed, overdueLibrary.length, todayStr]);

    // Ophalen (en tonen) van het Systeem Logboek (Live)
    useEffect(() => {
        if (userData && userData.role === 'admin') {
            const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'activityLogs'), orderBy('timestamp', 'desc'), limit(100));
            const unsubLogs = onSnapshot(q, (snap) => {
                const logs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                setActivityLogs(logs);

                if (!initialLoadRef.current) {
                    snap.docChanges().forEach((change) => {
                        if (change.type === 'added') {
                            const newLog = change.doc.data();
                            if (user && newLog.uid !== user.uid) { 
                                const actionText = formatLogAction(newLog);
                                showToast(`${newLog.userName} ${actionText}`, 'info');
                                if (notificationsAllowed) sendNotification("Activiteit in BoekenPlank", `${newLog.userName} ${actionText}`);
                            }
                        }
                    });
                } else {
                    setTimeout(() => { initialLoadRef.current = false; }, 1000);
                }
            }, console.error);
            return () => { unsubLogs(); initialLoadRef.current = true; };
        }
    }, [userData, user, notificationsAllowed]);

    const [currentMonthDate, setCurrentMonthDate] = useState(new Date());
    const [calendarLogData, setCalendarLogData] = useState({ isOpen: false, dateStr: '', bookId: '', pagesRead: '' });
    const [shareShelfData, setShareShelfData] = useState({ isOpen: false, shelfId: '', shelfName: '', email: '', loading: false, msg: '' });
    const [streakWeekOffset, setStreakWeekOffset] = useState(0);

    const [titleSuggestions, setTitleSuggestions] = useState([]);
    const [isSearchingTitle, setIsSearchingTitle] = useState(false);

    // ISBN scanner & kaften
    const [isScannerOpen, setIsScannerOpen] = useState(false);
    const [isLookingUpIsbn, setIsLookingUpIsbn] = useState(false);
    const [isRefetchingCover, setIsRefetchingCover] = useState(false);
    const [coverFetch, setCoverFetch] = useState({ running: false, current: 0, total: 0, found: 0 });
    const scanNextRef = useRef(false);
    const addBookFormRef = useRef(null);

    // Statistieken
    const [statsYear, setStatsYear] = useState(new Date().getFullYear());
    const [goalInput, setGoalInput] = useState('');

    // Nieuw design & functies
    const [isWhatNextOpen, setIsWhatNextOpen] = useState(false);
    const [isSharingYear, setIsSharingYear] = useState(false);

    // v13.1: offline, "Heb ik dit al?", gestopt/herlezen, vrienden
    const [isOnline, setIsOnline] = useState(() => navigator.onLine);
    const [checkScanOpen, setCheckScanOpen] = useState(false);
    const [checkResult, setCheckResult] = useState(null);
    const [stopFormOpen, setStopFormOpen] = useState(false);
    const [stopReason, setStopReason] = useState('');
    const [progressMinutes, setProgressMinutes] = useState('');
    const [recs, setRecs] = useState({ loading: false, groups: [], seedKey: '', error: '' });
    const [ocrState, setOcrState] = useState({ busy: false, progress: 0, label: '', done: false });
    const [clubs, setClubs] = useState([]);
    const [activeClubId, setActiveClubId] = useState(null);
    const [clubMessages, setClubMessages] = useState([]);
    const [clubDraft, setClubDraft] = useState('');
    const [revealed, setRevealed] = useState({});
    const [clubInvite, setClubInvite] = useState(null); // { book } of { clubId }
    const [inviteSelection, setInviteSelection] = useState([]);
    const clubMsgInitRef = useRef(true);
    const ocrInputRef = useRef(null);
    const [tagFilter, setTagFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('alle');
    const [formatFilter, setFormatFilter] = useState('alle');
    const [reactions, setReactions] = useState([]);
    const [friendFeed, setFriendFeed] = useState({ loading: false, items: [], loadedFor: '' });
    const [commentDrafts, setCommentDrafts] = useState({});
    const reactionsInitRef = useRef(true);

    useEffect(() => {
        const on = () => setIsOnline(true);
        const off = () => setIsOnline(false);
        window.addEventListener('online', on);
        window.addEventListener('offline', off);
        return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
    }, []);

    // Reacties van vrienden (op mijn boeken en op boeken van wie ik volg)
    const followingKey = (userData?.following || []).join(',');
    useEffect(() => {
        if (!user) return;
        const uids = [user.uid, ...(userData?.following || [])].slice(0, 30);
        reactionsInitRef.current = true;
        const unsub = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'reactions'), where('toUid', 'in', uids)), (snap) => {
            setReactions(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')));
            if (!reactionsInitRef.current) {
                snap.docChanges().forEach(ch => {
                    const r = ch.doc.data();
                    if (ch.type === 'added' && r.toUid === user.uid && r.fromUid !== user.uid) {
                        const what = r.text ? `reageerde op "${r.bookTitle}": ${r.text}` : `${r.emoji} bij "${r.bookTitle}"`;
                        showToast(`${r.fromName} ${what}`, 'info');
                        sendNotification('Nieuwe reactie', `${r.fromName} ${what}`);
                    }
                });
            }
            reactionsInitRef.current = false;
        }, (err) => console.warn('Reacties konden niet geladen worden', err));
        return () => unsub();
    }, [user, followingKey]);

    // Herinnering: bibliotheekboek morgen/vandaag terugbrengen (één keer per dag per boek)
    useEffect(() => {
        if (!user || myBooks.length === 0) return;
        const today = getTodayString();
        myBooks.forEach(b => {
            if (!b.isBorrowed || !b.borrowedDueDate) return;
            const days = Math.round((new Date(b.borrowedDueDate + 'T12:00:00') - new Date(today + 'T12:00:00')) / DAY_MS);
            if (days > 1) return;
            const key = `dueNotified_${b.id}_${today}`;
            try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) {}
            const text = days === 1 ? `Morgen terugbrengen: ${b.title}` : days === 0 ? `Vandaag terugbrengen: ${b.title}` : `${b.title} is ${-days} dag(en) te laat`;
            sendNotification('Bibliotheekboek 📚', text);
        });
    }, [myBooks, user]);

    useEffect(() => {
        if (activeTab === 'vrienden' && user) { try { localStorage.setItem(`reactionsSeen_${user.uid}`, new Date().toISOString()); } catch (e) {} }
    }, [activeTab, reactions.length]);

    // Leesclubs waar ik lid van ben
    useEffect(() => {
        if (!user) return;
        const unsub = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'clubs'), where('members', 'array-contains', user.uid)),
            (snap) => setClubs(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.lastMessageAt || b.createdAt || '').localeCompare(a.lastMessageAt || a.createdAt || ''))),
            (err) => console.warn('Leesclubs konden niet geladen worden', err));
        return () => unsub();
    }, [user]);

    // Berichten in mijn leesclubs (voor het gesprek én meldingen)
    const clubIdsKey = clubs.map(c => c.id).slice(0, 30).join(',');
    useEffect(() => {
        if (!user || !clubIdsKey) { setClubMessages([]); return; }
        clubMsgInitRef.current = true;
        const unsub = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'clubMessages'), where('clubId', 'in', clubIdsKey.split(','))), (snap) => {
            setClubMessages(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '')));
            if (!clubMsgInitRef.current) {
                snap.docChanges().forEach(ch => {
                    const m = ch.doc.data();
                    if (ch.type === 'added' && m.uid !== user.uid) {
                        showToast(`${m.name} in leesclub "${m.clubTitle || ''}": ${m.spoilerPage ? '(bericht vanaf p. ' + m.spoilerPage + ')' : m.text}`, 'info');
                        sendNotification(`Leesclub: ${m.clubTitle || ''}`, `${m.name}: ${m.text}`);
                    }
                });
            }
            clubMsgInitRef.current = false;
        }, (err) => console.warn('Clubberichten konden niet geladen worden', err));
        return () => unsub();
    }, [user, clubIdsKey]);

    // Aanraders laden als je het tabblad opent (1 dag bewaard)
    const loadRecommendations = async (force = false) => {
        const own = myBooks.filter(b => b.shelfId !== 'wishlist');
        const score = {};
        own.forEach(b => {
            const a = (b.author || '').split(',')[0].trim();
            if (!a || /^onbekend/i.test(a)) return;
            score[a] = (score[a] || 0) + (isFinishedBook(b) ? 2 : 1) + (b.rating >= 4 ? 2 : 0);
        });
        const authors = Object.entries(score).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([a]) => a);
        const tagScore = {};
        own.forEach(b => (b.tags || '').split(',').map(t => t.trim()).filter(Boolean).forEach(t => { tagScore[t] = (tagScore[t] || 0) + 1 + (b.rating >= 4 ? 1 : 0); }));
        const tags = Object.entries(tagScore).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([t]) => t);
        const seeds = [
            ...authors.map(a => ({ kind: 'author', label: `Meer van ${a}`, query: `inauthor:"${a}"`, olQuery: `author=${encodeURIComponent(a)}` })),
            ...tags.map(t => ({ kind: 'tag', label: `Omdat je graag ${t.toLowerCase()} leest`, query: `subject:"${t}"`, olQuery: `subject=${encodeURIComponent(t.toLowerCase())}` })),
        ];
        const seedKey = seeds.map(x => x.query).join('|');
        if (!seeds.length) { setRecs({ loading: false, groups: [], seedKey, error: '' }); return; }
        const cacheKey = `recs_${user.uid}_${currentProfile}`;
        if (!force) {
            try {
                const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
                if (cached && cached.seedKey === seedKey && Date.now() - cached.at < DAY_MS) { setRecs({ loading: false, groups: cached.groups, seedKey, error: '' }); return; }
            } catch (e) {}
        }
        if (!navigator.onLine) { setRecs(r => ({ ...r, loading: false, error: 'Je bent offline. Aanraders laden zodra je weer verbinding hebt.' })); return; }
        setRecs(r => ({ ...r, loading: true, error: '' }));
        try {
            const groups = await fetchRecommendations(seeds);
            setRecs({ loading: false, groups, seedKey, error: groups.every(g => !g.items.length) ? 'Er konden geen aanraders opgehaald worden. Probeer het later opnieuw.' : '' });
            try { localStorage.setItem(cacheKey, JSON.stringify({ seedKey, at: Date.now(), groups })); } catch (e) {}
        } catch (e) { setRecs(r => ({ ...r, loading: false, error: 'Aanraders laden mislukt.' })); }
    };
    useEffect(() => {
        if (activeTab === 'aanraders' && user && myBooks.length && !recs.loading && !recs.groups.length) loadRecommendations();
    }, [activeTab, user, myBooks.length, currentProfile]);

    // Vriendenfeed laden als je het tabblad opent
    useEffect(() => {
        if (activeTab !== 'vrienden' || !user || !userData) return;
        const following = userData.following || [];
        const key = following.join(',');
        if (friendFeed.loadedFor === key && friendFeed.items.length) return;
        const friends = allUsers.filter(u => following.includes(u.uid) && u.uid !== user.uid && (userData.role === 'admin' || (u.allowedCopiers || []).includes((userData.email || '').toLowerCase())));
        if (friends.length === 0) { setFriendFeed({ loading: false, items: [], loadedFor: key }); return; }
        let cancelled = false;
        setFriendFeed(f => ({ ...f, loading: true }));
        (async () => {
            const items = [];
            for (const friend of friends) {
                try {
                    const snap = await getDocs(collection(db, 'artifacts', appId, 'users', friend.uid, 'books'));
                    snap.docs.forEach(d => {
                        const b = { id: d.id, ...d.data() };
                        if (b.shelfId === 'wishlist' || b.profileId) return;
                        if (isFinishedBook(b) && b.finishedAt && (Date.now() - new Date(b.finishedAt)) / DAY_MS <= 120) items.push({ key: `${friend.uid}_${b.id}`, friend, book: b, kind: 'finished', date: b.finishedAt });
                        else if (!isFinishedBook(b) && !isStopped(b) && (parseInt(b.pagesRead) || 0) > 0) items.push({ key: `${friend.uid}_${b.id}`, friend, book: b, kind: 'reading', date: b.addedAt || '' });
                    });
                } catch (e) { console.warn('Boeken van', friend.name, 'niet leesbaar', e); }
            }
            items.sort((a, b) => (a.kind === b.kind ? (b.date || '').localeCompare(a.date || '') : a.kind === 'reading' ? -1 : 1));
            if (!cancelled) setFriendFeed({ loading: false, items: items.slice(0, 60), loadedFor: key });
        })();
        return () => { cancelled = true; };
    }, [activeTab, user, followingKey, allUsers]);
    const restoreInputRef = useRef(null);


    // Melding wanneer je een nieuwe badge verdient
    useEffect(() => {
        if (!user || myBooks.length === 0) return;
        const st = computeReaderStats(myBooks, myLogs);
        const earned = BADGES.filter(b => (st[b.stat] || 0) >= b.target).map(b => b.id);
        const key = `seenBadges_${user.uid}${currentProfile === 'main' ? '' : '_' + currentProfile}`;
        let seen = null;
        try { seen = JSON.parse(localStorage.getItem(key)); } catch (e) {}
        if (!Array.isArray(seen)) { try { localStorage.setItem(key, JSON.stringify(earned)); } catch (e) {} return; }
        const fresh = earned.filter(id => !seen.includes(id));
        if (fresh.length) {
            const badge = BADGES.find(b => b.id === fresh[0]);
            showToast(`Nieuwe badge verdiend: ${badge.name}! 🏅`);
            sendNotification('Nieuwe badge! 🏅', `${badge.name}: ${badge.desc}`);
            try { localStorage.setItem(key, JSON.stringify(Array.from(new Set([...seen, ...earned])))); } catch (e) {}
        }
    }, [myBooks, myLogs, user, currentProfile]);

    const initialBookState = { 
        title: '', author: '', isbn: '', shelfId: '', cover: '', totalPages: '', pagesRead: 0, tags: '', 
        format: 'fysiek', seriesName: '', seriesNumber: '', isBorrowed: false, 
        borrowedLibraryId: '', borrowedPerson: '', borrowedStartDate: getTodayString(), borrowedDueDate: '' 
    };
    const [newBook, setNewBook] = useState(initialBookState);
    const [newShelf, setNewShelf] = useState({ name: '', description: '', color: 'bg-amber-500', tags: '' });
    const [editShelfData, setEditShelfData] = useState({ isOpen: false, id: '', name: '', description: '', color: 'bg-amber-500', tags: '', _ownerUid: '' });
    
    const [newLibrary, setNewLibrary] = useState({ name: '', color: 'bg-blue-500' });
    const [editLibraryData, setEditLibraryData] = useState({ isOpen: false, id: '', name: '', color: 'bg-blue-500', _ownerUid: '' });

    const [isImporting, setIsImporting] = useState(false);
    const [importStats, setImportStats] = useState({ total: 0, current: 0 });
    const fileInputRef = useRef(null);
    const searchTimeoutRef = useRef(null);

    const [allowEmailInput, setAllowEmailInput] = useState('');
    const [viewingPublicUser, setViewingPublicUser] = useState(null);
    const [publicBooks, setPublicBooks] = useState([]);
    const [publicShelves, setPublicShelves] = useState([]);
    const [publicLibraries, setPublicLibraries] = useState([]);
    const [copyBookData, setCopyBookData] = useState({ isOpen: false, book: null, targetShelfId: '' });

    const [adminPushData, setAdminPushData] = useState({ isOpen: false, type: 'book', item: null, targetUid: '', targetShelfId: '', includeBooks: true });
    const [adminPushShelves, setAdminPushShelves] = useState([]);

    useEffect(() => {
        let unsubUserDoc = null;
        let fallbackTimer = null;
        const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
            // FIX: de vorige listener werd nooit opgeruimd (gaf fouten na uitloggen / dubbele listeners)
            if (unsubUserDoc) { unsubUserDoc(); unsubUserDoc = null; }
            if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
            setUser(currentUser);
            if (currentUser) {
                fallbackTimer = setTimeout(() => { setLoading(false); setDbError(true); }, 8000);
                const userDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUser.uid);
                unsubUserDoc = onSnapshot(userDocRef, (docSnap) => {
                    clearTimeout(fallbackTimer);
                    setDbError(false);
                    if (docSnap.exists()) { setUserData(docSnap.data()); } 
                    else { setUserData(null); }
                    setLoading(false);
                }, (err) => { clearTimeout(fallbackTimer); setDbError(true); setLoading(false); });
            } else {
                setUserData(null); setImpersonatedUser(null); setLoading(false);
            }
        });
        return () => { unsubscribeAuth(); if (unsubUserDoc) unsubUserDoc(); if (fallbackTimer) clearTimeout(fallbackTimer); };
    }, []);

    // Actief profiel kiezen (onthouden per toestel)
    useEffect(() => {
        if (!user || !userData) return;
        let saved = 'main';
        try { saved = localStorage.getItem(`activeProfile_${user.uid}`) || 'main'; } catch (e) {}
        if (saved !== 'main' && !(userData.profiles || []).some(p => p.id === saved)) saved = 'main';
        setCurrentProfileGlobal(saved);
        setCurrentProfile(saved);
    }, [user, (userData?.profiles || []).map(p => p.id).join(',')]);

    useEffect(() => {
        if (!user) return;
        setMyBooks([]); setMyShelves([]); setMyLogs([]); setMyLibraries([]);
        const mine = (s) => s.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => inProfile(x, currentProfile));
        const unsubBooks = onSnapshot(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), s => setMyBooks(mine(s)), console.error);
        const unsubShelves = onSnapshot(collection(db, 'artifacts', appId, 'users', user.uid, 'shelves'), s => setMyShelves(mine(s)), console.error);
        const unsubLogs = onSnapshot(collection(db, 'artifacts', appId, 'users', user.uid, 'readingLog'), s => setMyLogs(mine(s)), console.error);
        const unsubLibraries = onSnapshot(collection(db, 'artifacts', appId, 'users', user.uid, 'libraries'), s => setMyLibraries(mine(s)), console.error);
        const unsubStats = onSnapshot(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', statsDocId), d => { 
            if(d.exists()) setMyStats(d.data()); else setMyStats({ currentStreak: 0, lastReadDate: null });
        }, console.error);
        
        return () => { unsubBooks(); unsubShelves(); unsubLogs(); unsubLibraries(); unsubStats(); };
    }, [user, currentProfile]);

    useEffect(() => {
        if (!impersonatedUser || !user || impersonatedUser.uid === user.uid) {
            setImpBooks([]); setImpShelves([]); setImpLogs([]); setImpLibraries([]); return;
        }
        const unsubBooks = onSnapshot(collection(db, 'artifacts', appId, 'users', impersonatedUser.uid, 'books'), s => setImpBooks(s.docs.map(d => ({ id: d.id, ...d.data(), _owner: impersonatedUser.name, _ownerUid: impersonatedUser.uid }))), console.error);
        const unsubShelves = onSnapshot(collection(db, 'artifacts', appId, 'users', impersonatedUser.uid, 'shelves'), s => setImpShelves(s.docs.map(d => ({ id: d.id, ...d.data(), _owner: impersonatedUser.name, _ownerUid: impersonatedUser.uid }))), console.error);
        const unsubLogs = onSnapshot(collection(db, 'artifacts', appId, 'users', impersonatedUser.uid, 'readingLog'), s => setImpLogs(s.docs.map(d => ({ id: d.id, ...d.data(), _owner: impersonatedUser.name, _ownerUid: impersonatedUser.uid }))), console.error);
        const unsubLibraries = onSnapshot(collection(db, 'artifacts', appId, 'users', impersonatedUser.uid, 'libraries'), s => setImpLibraries(s.docs.map(d => ({ id: d.id, ...d.data(), _ownerUid: impersonatedUser.uid }))), console.error);

        return () => { unsubBooks(); unsubShelves(); unsubLogs(); unsubLibraries(); };
    }, [impersonatedUser, user]);

    useEffect(() => {
        if (!viewingPublicUser) {
            setPublicBooks([]); setPublicShelves([]); setPublicLibraries([]); return;
        }
        const unsubPubBooks = onSnapshot(collection(db, 'artifacts', appId, 'users', viewingPublicUser.uid, 'books'), s => setPublicBooks(s.docs.map(d => ({ id: d.id, ...d.data() })).filter(isMainProfileItem)));
        const unsubPubShelves = onSnapshot(collection(db, 'artifacts', appId, 'users', viewingPublicUser.uid, 'shelves'), s => setPublicShelves(s.docs.map(d => ({ id: d.id, ...d.data() })).filter(isMainProfileItem)));
        const unsubPubLibraries = onSnapshot(collection(db, 'artifacts', appId, 'users', viewingPublicUser.uid, 'libraries'), s => setPublicLibraries(s.docs.map(d => ({ id: d.id, ...d.data() }))));
        
        return () => { unsubPubBooks(); unsubPubShelves(); unsubPubLibraries(); };
    }, [viewingPublicUser]);

    useEffect(() => {
        if (user) {
            const unsubUsers = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'users'), s => setAllUsers(s.docs.map(d => ({ uid: d.id, ...d.data() }))), console.error);
            return () => unsubUsers();
        } else {
            setAllUsers([]);
        }
    }, [user]);

    useEffect(() => {
        if(adminPushData.targetUid && adminPushData.type === 'book') {
            getDocs(collection(db, 'artifacts', appId, 'users', adminPushData.targetUid, 'shelves')).then(snap => {
                setAdminPushShelves(snap.docs.map(d => ({id: d.id, ...d.data()})));
            });
        } else {
            setAdminPushShelves([]);
        }
    }, [adminPushData.targetUid, adminPushData.type]);

    // HULPFUNCTIE: Log Activiteit
    const logActivity = async (action, details) => {
        if (!user || !userData) return;
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'activityLogs'), {
                uid: user.uid,
                userName: userData.name,
                action,
                details,
                timestamp: new Date().toISOString()
            });
        } catch(e) { console.error("Kon log niet opslaan", e); }
    };

    const formatLogAction = (log) => {
        if(!log || !log.action) return 'voerde een actie uit.';
        switch(log.action) {
            case 'add_book': return `voegde het boek "${log.details.title}" toe.`;
            case 'edit_book': return `heeft de gegevens van "${log.details.title}" gewijzigd.`;
            case 'delete_book': return `heeft het boek "${log.details.title}" verwijderd.`;
            case 'read_pages': return `update de leesvoortgang van "${log.details.title}".`;
            case 'add_shelf': return `maakte het schap "${log.details.name}" aan.`;
            case 'edit_shelf': return `heeft het schap "${log.details.name}" gewijzigd.`;
            case 'delete_shelf': return `heeft het schap "${log.details.name}" verwijderd.`;
            case 'add_library': return `voegde bibliotheek "${log.details.name}" toe.`;
            case 'edit_library': return `heeft bibliotheek "${log.details.name}" gewijzigd.`;
            case 'delete_library': return `heeft bibliotheek "${log.details.name}" verwijderd.`;
            case 'add_review': return `schreef een review voor "${log.details.title}".`;
            case 'lend_book': return `heeft "${log.details.title}" uitgeleend aan ${log.details.to}.`;
            case 'return_book': return `heeft "${log.details.title}" teruggekregen.`;
            case 'add_note': return `voegde een notitie/quote toe aan "${log.details.title}".`;
            case 'delete_note': return `verwijderde een notitie bij "${log.details.title}".`;
            case 'move_book': return `verplaatste "${log.details.title}" naar een ander schap.`;
            case 'share_shelf': return `deelde schap "${log.details.name}" met ${log.details.to}.`;
            case 'push_item': return `pushte een ${log.details.type} ("${log.details.name}") naar een gebruiker.`;
            case 'import_csv': return `heeft zojuist ${log.details.count} boeken geïmporteerd.`;
            case 'undo_read': return `heeft een leessessie geannuleerd.`;
            case 'delete_log': return `verwijderde een leessessie uit de kalender.`;
            default: return `voerde een actie uit.`;
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault(); setLoading(true);
        try { const provider = new GoogleAuthProvider(); await signInWithPopup(auth, provider); } 
        catch (err) { console.error("Login fout:", err); setLoading(false); }
    };

    const handleCreateProfile = async (e) => {
        e.preventDefault(); if (!user || !profileForm.name || !profileForm.email) return;
        let isAdmin = false;
        try { const usersSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'users')); if (usersSnap.empty) isAdmin = true; } catch (e) {}
        const userRef = doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid);
        await setDoc(userRef, { name: profileForm.name, email: profileForm.email.toLowerCase(), role: isAdmin ? 'admin' : 'user', allowedCopiers: [], createdAt: new Date().toISOString() });
    };

    const handleLogout = async () => { await signOut(auth); setActiveTab('alle'); };
    
    const requestConfirm = (text, action) => setConfirmDialog({ isOpen: true, text, action });
    const executeConfirm = () => { if (confirmDialog.action) confirmDialog.action(); setConfirmDialog({ isOpen: false, text: '', action: null }); };

    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        // FIX: een oude timer verborg een nieuwe melding te vroeg
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => setToast(p => ({ ...p, show: false })), 3500);
    };

    const handleAddAllowedUser = async (e) => {
        e.preventDefault();
        if (!allowEmailInput || !userData) return;
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), {
                allowedCopiers: arrayUnion(allowEmailInput.toLowerCase())
            });
            setAllowEmailInput('');
            showToast("Gebruiker toegevoegd aan je toegangslijst!");
        } catch (err) { showToast("Fout bij toevoegen", "error"); }
    };

    const handleRemoveAllowedUser = async (emailToRemove) => {
        if (!userData) return;
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), {
                allowedCopiers: arrayRemove(emailToRemove)
            });
            showToast("Toegang ingetrokken.", "info");
        } catch (err) {}
    };

    const handleCopyBookConfirm = async (e) => {
        e.preventDefault();
        if (!user || !copyBookData.book || !copyBookData.targetShelfId) return;
        
        const bookToCopy = copyBookData.book;
        const newBookData = {
            title: bookToCopy.title || 'Onbekend',
            author: bookToCopy.author || 'Onbekend',
            cover: bookToCopy.cover || '',
            isbn: bookToCopy.isbn || '',
            totalPages: parseInt(bookToCopy.totalPages) || 0,
            tags: bookToCopy.tags || '',
            format: bookToCopy.format || 'fysiek',
            seriesName: bookToCopy.seriesName || '',
            seriesNumber: bookToCopy.seriesNumber || '',
            shelfId: copyBookData.targetShelfId,
            pagesRead: 0,
            rating: 0,
            review: '',
            notes: [],
            lentTo: null,
            lentDate: null,
            isBorrowed: false,
            borrowedLibraryId: '',
            borrowedPerson: '',
            borrowedStartDate: '',
            borrowedDueDate: '',
            addedAt: new Date().toISOString()
        };

        try {
            await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), newBookData);
            setCopyBookData({ isOpen: false, book: null, targetShelfId: '' });
            showToast(`"${newBookData.title}" is gekopieerd naar je bibliotheek!`);
            logActivity('add_book', { title: newBookData.title });
        } catch (err) {
            showToast("Er ging iets mis met kopiëren.", "error");
        }
    };

    const handleAdminPushConfirm = async (e) => {
        e.preventDefault();
        if (!userData || userData.role !== 'admin' || !adminPushData.item || !adminPushData.targetUid) return;

        try {
            if (adminPushData.type === 'book') {
                if (!adminPushData.targetShelfId) return;
                const bookToCopy = adminPushData.item;
                const newBookData = {
                    title: bookToCopy.title || 'Onbekend',
                    author: bookToCopy.author || 'Onbekend',
                    cover: bookToCopy.cover || '',
                    isbn: bookToCopy.isbn || '',
                    totalPages: parseInt(bookToCopy.totalPages) || 0,
                    tags: bookToCopy.tags || '',
                    format: bookToCopy.format || 'fysiek',
                    seriesName: bookToCopy.seriesName || '',
                    seriesNumber: bookToCopy.seriesNumber || '',
                    shelfId: adminPushData.targetShelfId,
                    pagesRead: 0,
                    rating: 0,
                    review: '',
                    notes: [],
                    lentTo: null,
                    lentDate: null,
                    isBorrowed: false,
                    borrowedLibraryId: '',
                    borrowedPerson: '',
                    borrowedStartDate: '',
                    borrowedDueDate: '',
                    addedAt: new Date().toISOString()
                };
                await addDoc(collection(db, 'artifacts', appId, 'users', adminPushData.targetUid, 'books'), newBookData);
                logActivity('push_item', { type: 'boek', name: newBookData.title, to: adminPushData.targetUid });
                showToast(`Boek succesvol naar de gebruiker gepusht!`);
            } 
            else if (adminPushData.type === 'shelf') {
                const shelfToCopy = adminPushData.item;
                
                const newShelfRef = await addDoc(collection(db, 'artifacts', appId, 'users', adminPushData.targetUid, 'shelves'), {
                    name: shelfToCopy.name,
                    description: shelfToCopy.description || '',
                    color: shelfToCopy.color || 'bg-amber-500',
                    tags: shelfToCopy.tags || '',
                    order: 99,
                    createdAt: new Date().toISOString()
                });
                
                if (adminPushData.includeBooks) {
                    const ownerUid = shelfToCopy._ownerUid || user.uid;
                    const booksToCopy = books.filter(b => b.shelfId === shelfToCopy.id && (b._ownerUid === ownerUid || (!b._ownerUid && ownerUid === user.uid)));
                    
                    for (const b of booksToCopy) {
                        await addDoc(collection(db, 'artifacts', appId, 'users', adminPushData.targetUid, 'books'), {
                            title: b.title || 'Onbekend',
                            author: b.author || 'Onbekend',
                            cover: b.cover || '',
                            isbn: b.isbn || '',
                            totalPages: parseInt(b.totalPages) || 0,
                            tags: b.tags || '',
                            format: b.format || 'fysiek',
                            seriesName: b.seriesName || '',
                            seriesNumber: b.seriesNumber || '',
                            shelfId: newShelfRef.id, 
                            pagesRead: 0,
                            rating: 0,
                            review: '',
                            notes: [],
                            lentTo: null,
                            lentDate: null,
                            isBorrowed: false,
                            borrowedLibraryId: '',
                            borrowedPerson: '',
                            borrowedStartDate: '',
                            borrowedDueDate: '',
                            addedAt: new Date().toISOString()
                        });
                    }
                    showToast(`Schap mét boeken succesvol gepusht!`);
                } else {
                    showToast(`Leeg schap succesvol gepusht!`);
                }
                logActivity('push_item', { type: 'schap', name: shelfToCopy.name, to: adminPushData.targetUid });
            }
            else if (adminPushData.type === 'library') {
                const libToCopy = adminPushData.item;
                await addDoc(collection(db, 'artifacts', appId, 'users', adminPushData.targetUid, 'libraries'), {
                    name: libToCopy.name,
                    color: libToCopy.color || 'bg-blue-500',
                    createdAt: new Date().toISOString()
                });
                logActivity('push_item', { type: 'bibliotheek', name: libToCopy.name, to: adminPushData.targetUid });
                showToast(`Bibliotheek locatie succesvol gepusht!`);
            }

            setAdminPushData({ isOpen: false, type: 'book', item: null, targetUid: '', targetShelfId: '', includeBooks: true });
        } catch(err) {
            showToast("Fout bij pushen.", "error");
        }
    };

    const performBookSearch = async (query) => {
        if (!query || query.length < 3) {
            setTitleSuggestions([]);
            return;
        }
        setIsSearchingTitle(true);
        setApiLimitError(false);
        
        let combinedResults = [];
        try {
            const data = await googleBooks(query, 5);
            if (data && data.rateLimited) {
                setApiLimitError(true);
            } else if (data) {
                if (data.items) {
                    const gbResults = data.items.map(item => ({ id: item.id, title: item.volumeInfo.title, author: item.volumeInfo.authors ? item.volumeInfo.authors[0] : null, totalPages: item.volumeInfo.pageCount, cover: item.volumeInfo.imageLinks?.thumbnail?.replace('http:', 'https:') }));
                    combinedResults = [...combinedResults, ...gbResults];
                }
            }
        } catch(err) {}
        
        try {
            const res = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=4&fields=key,title,author_name,number_of_pages_median,cover_i`);
            if(res.ok) {
                const data = await res.json();
                if (data.docs) {
                    const olResults = data.docs.map(doc => ({ id: doc.key, title: doc.title, author: doc.author_name ? doc.author_name[0] : null, totalPages: doc.number_of_pages_median, cover: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null }));
                    combinedResults = [...combinedResults, ...olResults];
                }
            }
        } catch(err) {}
        
        const uniqueResults = Array.from(new Map(combinedResults.map(item => [item.title?.toLowerCase(), item])).values());
        setTitleSuggestions(uniqueResults.slice(0, 6));
        setIsSearchingTitle(false);
    };

    const handleTitleChange = (e) => {
        const q = e.target.value;
        setNewBook({...newBook, title: q});
        
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        if(q.length < 3) { setTitleSuggestions([]); setIsSearchingTitle(false); setApiLimitError(false); return; }
        
        setIsSearchingTitle(true);
        setApiLimitError(false);
        
        searchTimeoutRef.current = setTimeout(() => {
            performBookSearch(q);
        }, 1200); 
    };

    const selectTitleSuggestion = (item) => {
        setNewBook(p => ({ ...p, title: item.title || p.title, author: item.author || p.author, totalPages: item.totalPages || p.totalPages, cover: item.cover || p.cover }));
        setTitleSuggestions([]);
    };

    const toggleShelf = (shelfId) => {
        setExpandedShelves(prev => prev.includes(shelfId) ? prev.filter(id => id !== shelfId) : [...prev, shelfId]);
    };

    const handleAddShelf = async (e) => {
        e.preventDefault(); if (!activeUserId || !newShelf.name) return;
        await addDoc(collection(db, 'artifacts', appId, 'users', activeUserId, 'shelves'), { ...newShelf, color: newShelf.color || 'bg-amber-500', tags: newShelf.tags || '', order: myShelves.length, createdAt: new Date().toISOString() });
        logActivity('add_shelf', { name: newShelf.name });
        setNewShelf({ name: '', description: '', color: 'bg-amber-500', tags: '' }); setIsShelfModalOpen(false);
        showToast("Nieuw schap toegevoegd!");
    };

    const handleUpdateShelf = async (e) => {
        e.preventDefault(); if(!activeUserId || !editShelfData.id) return;
        const ownerUid = editShelfData._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'shelves', editShelfData.id), { name: editShelfData.name, description: editShelfData.description, color: editShelfData.color, tags: editShelfData.tags || '' });
        logActivity('edit_shelf', { name: editShelfData.name });
        setEditShelfData({ isOpen: false, id: '', name: '', description: '', color: 'bg-amber-500', tags: '', _ownerUid: '' });
        showToast("Schap succesvol bewerkt!");
    };

    const handleAddLibrary = async (e) => {
        e.preventDefault(); if (!activeUserId || !newLibrary.name) return;
        await addDoc(collection(db, 'artifacts', appId, 'users', activeUserId, 'libraries'), { ...newLibrary, color: newLibrary.color || 'bg-blue-500', createdAt: new Date().toISOString() });
        logActivity('add_library', { name: newLibrary.name });
        setNewLibrary({ name: '', color: 'bg-blue-500' }); setIsLibraryModalOpen(false);
        showToast("Bibliotheek toegevoegd!");
    };

    const handleUpdateLibrary = async (e) => {
        e.preventDefault(); if(!activeUserId || !editLibraryData.id) return;
        const ownerUid = editLibraryData._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'libraries', editLibraryData.id), { name: editLibraryData.name, color: editLibraryData.color });
        logActivity('edit_library', { name: editLibraryData.name });
        setEditLibraryData({ isOpen: false, id: '', name: '', color: 'bg-blue-500', _ownerUid: '' });
        showToast("Bibliotheek succesvol bewerkt!");
    };

    const handleDeleteLibrary = async (id, name, ownerUid) => {
         if (!activeUserId) return;
         const targetUid = ownerUid || user.uid;
         requestConfirm(`Bibliotheek "${name}" definitief verwijderen?`, async () => { 
             await deleteDoc(doc(db, 'artifacts', appId, 'users', targetUid, 'libraries', id)); 
             logActivity('delete_library', { name: name });
             showToast("Bibliotheek verwijderd.", "info");
         });
    };

    const openAddBookModal = (withScanner = false) => {
        let lastShelf = '';
        try { lastShelf = localStorage.getItem('lastShelfId') || ''; } catch (e) {}
        const shelfExists = lastShelf === 'wishlist' || shelves.some(s => s.id === lastShelf);
        setNewBook({ ...initialBookState, shelfId: shelfExists ? lastShelf : '' });
        setTitleSuggestions([]);
        setIsBookModalOpen(true);
        if (withScanner) setIsScannerOpen(true);
    };

    const closeAddBookModal = () => {
        setIsBookModalOpen(false); setIsScannerOpen(false); setTitleSuggestions([]); setIsSearchingTitle(false);
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };

    const handleIsbnDetected = async (isbn) => {
        setIsScannerOpen(false);
        setIsLookingUpIsbn(true);
        setTitleSuggestions([]);
        if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
        setIsSearchingTitle(false);
        setNewBook(p => ({ ...p, isbn }));
        const info = await lookupIsbn(isbn);
        setNewBook(p => ({
            ...p,
            isbn,
            title: info.title || p.title,
            author: info.author || p.author,
            totalPages: info.totalPages || p.totalPages,
            cover: info.cover || p.cover,
            tags: p.tags || info.tags,
        }));
        setIsLookingUpIsbn(false);
        if (!info.found && info.rateLimited) showToast('Google Books weigert even nieuwe opzoekingen. Het ISBN is ingevuld; vul titel en auteur zelf aan of probeer straks opnieuw.', 'error');
        else if (!info.found) showToast(`ISBN ${isbn} staat niet in Google Books of Open Library. Vul titel en auteur zelf in.`, 'info');
        else if (!info.cover) showToast(`"${info.title}" gevonden, maar zonder kaft. Maak eventueel een foto.`, 'info');
        else showToast(`"${info.title}" gevonden!`);
    };

    const handleAddBook = async (e) => {
        e.preventDefault(); if (!activeUserId || !newBook.title || !newBook.shelfId) return;
        const scanNext = scanNextRef.current;
        scanNextRef.current = false;
        
        let targetUid = activeUserId;
        if (newBook.shelfId !== 'wishlist') {
            const selectedShelf = shelves.find(s => s.id === newBook.shelfId);
            if (selectedShelf) targetUid = selectedShelf._ownerUid || user.uid;
        }

        const totalPages = parseInt(newBook.totalPages) || 0;
        const pagesRead = parseInt(newBook.pagesRead) || 0;
        try {
            await addDoc(collection(db, 'artifacts', appId, 'users', targetUid, 'books'), { 
                ...newBook, 
                isbn: normalizeIsbn(newBook.isbn) || cleanIsbn(newBook.isbn),
                author: newBook.author || 'Onbekend', 
                totalPages, 
                pagesRead, 
                tags: newBook.tags || '',
                format: newBook.format || 'fysiek',
                seriesName: newBook.seriesName || '',
                seriesNumber: newBook.seriesNumber || '',
                isBorrowed: newBook.isBorrowed || false,
                borrowedLibraryId: newBook.borrowedLibraryId || '',
                borrowedPerson: newBook.borrowedPerson || '',
                borrowedStartDate: newBook.borrowedStartDate || '',
                borrowedDueDate: newBook.borrowedDueDate || '',
                rating: 0, 
                review: '', 
                notes: [],
                lentTo: null,
                lentDate: null,
                finishedAt: (totalPages > 0 && pagesRead >= totalPages) ? new Date().toISOString() : null,
                addedAt: new Date().toISOString() 
            });
        } catch (err) {
            console.error(err);
            showToast('Opslaan mislukt. Probeer opnieuw.', 'error');
            return;
        }
        try { localStorage.setItem('lastShelfId', newBook.shelfId); } catch (e) {}
        
        logActivity('add_book', { title: newBook.title });
        setTitleSuggestions([]);
        if (scanNext) {
            setNewBook({ ...initialBookState, shelfId: newBook.shelfId, format: newBook.format });
            setIsScannerOpen(true);
            showToast(`"${newBook.title}" toegevoegd! Scan het volgende boek.`);
        } else {
            setNewBook(initialBookState); setIsBookModalOpen(false);
            showToast("Boek toegevoegd aan bibliotheek!");
        }
    };

    // Kaft opnieuw zoeken voor het boek dat bewerkt wordt
    const handleRefetchCover = async () => {
        if (!editBookData) return;
        setIsRefetchingCover(true);
        let cover = '';
        const isbn = normalizeIsbn(editBookData.isbn);
        if (isbn) cover = (await lookupIsbn(isbn)).cover;
        if (!cover && editBookData.title) cover = await lookupCoverByTitle(editBookData.title, editBookData.author);
        setIsRefetchingCover(false);
        if (cover) { setEditBookData(p => ({ ...p, cover })); showToast('Kaft gevonden! Vergeet niet op te slaan.'); }
        else showToast('Geen kaft gevonden. Maak eventueel een foto.', 'info');
    };

    // Zoekt automatisch kaften voor alle eigen boeken zonder kaft
    const handleFetchMissingCovers = async () => {
        const targets = books.filter(b => !b.cover && b.title);
        if (targets.length === 0) { showToast('Al je boeken hebben al een kaft!'); return; }
        setCoverFetch({ running: true, current: 0, total: targets.length, found: 0 });
        let found = 0;
        for (let i = 0; i < targets.length; i++) {
            const b = targets[i];
            let cover = '';
            try {
                const isbn = normalizeIsbn(b.isbn);
                if (isbn) cover = (await lookupIsbn(isbn)).cover;
                if (!cover) cover = await lookupCoverByTitle(b.title, b.author);
                if (cover) {
                    await updateDoc(doc(db, 'artifacts', appId, 'users', b._ownerUid || user.uid, 'books', b.id), { cover });
                    found++;
                }
            } catch (e) { console.warn('Kaft zoeken mislukt voor', b.title, e); }
            setCoverFetch({ running: true, current: i + 1, total: targets.length, found });
            await sleep(1000); // niet te snel, anders blokkeert de API
        }
        setCoverFetch({ running: false, current: 0, total: 0, found: 0 });
        showToast(`Klaar! ${found} van de ${targets.length} kaften gevonden.`, found > 0 ? 'success' : 'info');
    };

    // ---------- Profielen ----------
    const PROFILE_COLORS = ['bg-sky-500', 'bg-pink-500', 'bg-emerald-500', 'bg-violet-500', 'bg-rose-500', 'bg-teal-500'];
    const profileList = userData?.profiles || [];
    const activeProfileObj = currentProfile === 'main' ? null : profileList.find(p => p.id === currentProfile);
    const switchProfile = (id) => {
        setCurrentProfileGlobal(id);
        setCurrentProfile(id);
        try { localStorage.setItem(`activeProfile_${user.uid}`, id); } catch (e) {}
        setIsProfileMenuOpen(false);
        setImpersonatedUser(null);
        setSelectedBook(null);
        switchTab('alle');
        const p = profileList.find(x => x.id === id);
        showToast(id === 'main' ? 'Terug in je eigen profiel.' : `Je bent nu in het profiel van ${p ? p.name : 'je kind'}.`);
    };
    const [newProfileName, setNewProfileName] = useState('');
    const handleAddProfile = async (e) => {
        e.preventDefault();
        const name = newProfileName.trim();
        if (!name) return;
        const prof = { id: 'p' + Date.now().toString(36), name, color: PROFILE_COLORS[profileList.length % PROFILE_COLORS.length], createdAt: new Date().toISOString() };
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), { profiles: arrayUnion(prof) });
            setNewProfileName('');
            showToast(`Profiel "${name}" aangemaakt. Wissel via je naam linksboven.`);
        } catch (err) { console.error(err); showToast('Profiel aanmaken mislukt.', 'error'); }
    };
    const handleRemoveProfile = (prof) => requestConfirm(`Profiel "${prof.name}" verwijderen? Alle boeken, schappen en leesdagen van dit profiel worden ook verwijderd. Dit kan niet ongedaan gemaakt worden.`, async () => {
        try {
            for (const col of ['books', 'shelves', 'libraries', 'readingLog']) {
                const snap = await getDocs(collection(db, 'artifacts', appId, 'users', user.uid, col));
                await Promise.all(snap.docs.filter(d => d.data().profileId === prof.id).map(d => deleteDoc(d.ref)));
            }
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), { profiles: arrayRemove(prof) });
            if (currentProfile === prof.id) switchProfile('main');
            showToast(`Profiel "${prof.name}" verwijderd.`);
        } catch (err) { console.error(err); showToast('Verwijderen mislukt.', 'error'); }
    });

    // ---------- Leesclubs ----------
    const clubRef = (id) => doc(db, 'artifacts', appId, 'public', 'data', 'clubs', id);
    const syncClubProgress = (book, pages) => {
        if (!book || book._ownerUid) return;
        clubs.filter(c => c.bookIds && c.bookIds[user.uid] === book.id).forEach(c => {
            updateDoc(clubRef(c.id), { [`progress.${user.uid}`]: { pages: parseInt(pages) || 0, total: parseInt(book.totalPages) || 0, updatedAt: new Date().toISOString() } }).catch(e => console.warn(e));
        });
    };
    const handleCreateClub = async () => {
        const book = clubInvite.book;
        const members = [user.uid, ...inviteSelection];
        const memberNames = { [user.uid]: userData.name };
        inviteSelection.forEach(uid => { const u = allUsers.find(x => x.uid === uid); memberNames[uid] = u ? u.name : 'Lezer'; });
        try {
            const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'clubs'), {
                title: book.title, author: book.author || '', cover: coverForLog(book.cover) || '', isbn: normalizeIsbn(book.isbn) || '',
                totalPages: parseInt(book.totalPages) || 0, createdBy: user.uid, createdByName: userData.name,
                members, memberNames, bookIds: { [user.uid]: book.id },
                progress: { [user.uid]: { pages: parseInt(book.pagesRead) || 0, total: parseInt(book.totalPages) || 0, updatedAt: new Date().toISOString() } },
                createdAt: new Date().toISOString(),
            });
            setClubInvite(null); setInviteSelection([]); setSelectedBook(null);
            setActiveClubId(ref.id); switchTab('leesclubs');
            showToast(`Leesclub voor "${book.title}" gestart${inviteSelection.length ? ` met ${inviteSelection.length} vriend(en)` : ''}.`);
        } catch (e) { console.error(e); showToast('Leesclub starten mislukt. Mogelijk staan de databaseregels dit (nog) niet toe.', 'error'); }
    };
    const handleInviteMore = async () => {
        const club = clubs.find(c => c.id === clubInvite.clubId);
        if (!club || !inviteSelection.length) { setClubInvite(null); return; }
        const updates = { members: arrayUnion(...inviteSelection) };
        inviteSelection.forEach(uid => { const u = allUsers.find(x => x.uid === uid); updates[`memberNames.${uid}`] = u ? u.name : 'Lezer'; });
        try { await updateDoc(clubRef(club.id), updates); showToast('Uitgenodigd!'); } catch (e) { showToast('Uitnodigen mislukt.', 'error'); }
        setClubInvite(null); setInviteSelection([]);
    };
    const handleLinkClubBook = async (club, book) => {
        try {
            await updateDoc(clubRef(club.id), { [`bookIds.${user.uid}`]: book.id, [`progress.${user.uid}`]: { pages: parseInt(book.pagesRead) || 0, total: parseInt(book.totalPages) || club.totalPages || 0, updatedAt: new Date().toISOString() } });
            showToast('Je exemplaar is gekoppeld. Je voortgang wordt nu gedeeld.');
        } catch (e) { showToast('Koppelen mislukt.', 'error'); }
    };
    const handleJoinWithWishlist = async (club) => {
        try {
            const ref = await addToWishlist({ title: club.title, author: club.author, cover: club.cover, isbn: club.isbn, totalPages: club.totalPages });
            await handleLinkClubBook(club, { id: ref.id, pagesRead: 0, totalPages: club.totalPages });
        } catch (e) { showToast('Toevoegen mislukt.', 'error'); }
    };
    const handleLeaveClub = (club) => requestConfirm(`Leesclub "${club.title}" verlaten?`, async () => {
        try {
            await updateDoc(clubRef(club.id), { members: arrayRemove(user.uid) });
            setActiveClubId(null);
            showToast('Je hebt de leesclub verlaten.');
        } catch (e) { showToast('Verlaten mislukt.', 'error'); }
    });
    const myClubPages = (club) => (club.progress && club.progress[user.uid] ? club.progress[user.uid].pages : 0) || 0;
    const handleSendClubMessage = async (e, club) => {
        e.preventDefault();
        const text = clubDraft.trim();
        if (!text) return;
        const page = myClubPages(club);
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'clubMessages'), {
                clubId: club.id, clubTitle: club.title, uid: user.uid, name: userData.name, text, page, createdAt: new Date().toISOString(),
            });
            updateDoc(clubRef(club.id), { lastMessageAt: new Date().toISOString() }).catch(() => {});
            setClubDraft('');
        } catch (err) { showToast('Versturen mislukt.', 'error'); }
    };

    // ---------- Volgen & reacties ----------
    const handleToggleFollow = async (uid) => {
        const following = userData.following || [];
        const isFollowing = following.includes(uid);
        try {
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', user.uid), { following: isFollowing ? arrayRemove(uid) : arrayUnion(uid) });
            const u = allUsers.find(x => x.uid === uid);
            showToast(isFollowing ? `Je volgt ${u?.name || 'deze lezer'} niet meer.` : `Je volgt nu ${u?.name || 'deze lezer'}.`);
        } catch (e) { console.error(e); showToast('Volgen lukte niet.', 'error'); }
    };

    const sendReaction = async (toUid, book, { emoji = '', text = '' }) => {
        try {
            await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'reactions'), {
                toUid, bookId: book.id, bookTitle: book.title || '', fromUid: user.uid, fromName: userData.name || 'Iemand',
                emoji, text, createdAt: new Date().toISOString(),
            });
            return true;
        } catch (e) { console.error(e); showToast('Reageren lukte niet. Mogelijk staan de databaseregels dit (nog) niet toe.', 'error'); return false; }
    };

    const handleReactEmoji = async (item, emoji) => {
        const mine = reactions.find(r => r.bookId === item.book.id && r.toUid === item.friend.uid && r.fromUid === user.uid && r.emoji === emoji && !r.text);
        if (mine) {
            try { await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'reactions', mine.id)); } catch (e) {}
            return;
        }
        await sendReaction(item.friend.uid, item.book, { emoji });
    };

    const handleComment = async (item) => {
        const text = (commentDrafts[item.key] || '').trim();
        if (!text) return;
        if (await sendReaction(item.friend.uid, item.book, { text })) setCommentDrafts(d => ({ ...d, [item.key]: '' }));
    };

    const addToWishlist = async (data) => {
        const ref = await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), {
            title: data.title, author: data.author || 'Onbekend', isbn: data.isbn || '', cover: data.cover || '',
            totalPages: parseInt(data.totalPages) || 0, pagesRead: 0, tags: data.tags || '', format: 'fysiek',
            seriesName: data.seriesName || '', seriesNumber: data.seriesNumber || '', shelfId: 'wishlist',
            isBorrowed: false, borrowedLibraryId: '', borrowedPerson: '', borrowedStartDate: '', borrowedDueDate: '',
            rating: 0, review: '', notes: [], lentTo: null, lentDate: null, finishedAt: null, addedAt: new Date().toISOString(),
        });
        logActivity('add_book', { title: data.title });
        return ref;
    };

    const handleWantToRead = async (item) => {
        const exists = books.find(b => (normalizeIsbn(b.isbn) && normalizeIsbn(b.isbn) === normalizeIsbn(item.book.isbn)) || (b.title || '').trim().toLowerCase() === (item.book.title || '').trim().toLowerCase());
        if (exists) { showToast(`"${item.book.title}" heb je al${exists.shelfId === 'wishlist' ? ' op je wensenlijst' : ''}.`, 'info'); return; }
        try {
            await addToWishlist(item.book);
            showToast(`"${item.book.title}" staat op je wensenlijst.`);
            sendReaction(item.friend.uid, item.book, { emoji: '📚', text: 'wil dit ook lezen' });
        } catch (e) { showToast('Toevoegen mislukt.', 'error'); }
    };

    // ---------- "Heb ik dit al?" ----------
    const findOwned = (isbn, title) => {
        const t = (title || '').trim().toLowerCase();
        return books.filter(b => (isbn && normalizeIsbn(b.isbn) === isbn) || (t && (b.title || '').trim().toLowerCase() === t));
    };
    const handleCheckIsbn = async (isbn) => {
        setCheckScanOpen(false);
        const direct = findOwned(isbn, '');
        if (direct.length) { setCheckResult({ loading: false, isbn, matches: direct, info: null }); if (navigator.vibrate) navigator.vibrate([60, 60, 60]); return; }
        setCheckResult({ loading: true, isbn, matches: [], info: null });
        const info = navigator.onLine ? await lookupIsbn(isbn) : { found: false };
        setCheckResult({ loading: false, isbn, matches: findOwned(isbn, info.title), info });
    };
    const handleCheckAddWishlist = async () => {
        const { isbn, info } = checkResult;
        if (!info || !info.found) {
            setCheckResult(null);
            setNewBook({ ...initialBookState, isbn, shelfId: 'wishlist' });
            setIsBookModalOpen(true);
            return;
        }
        try { await addToWishlist({ ...info, isbn }); showToast(`"${info.title}" staat op je wensenlijst.`); }
        catch (e) { showToast('Toevoegen mislukt.', 'error'); }
        setCheckResult(null);
    };
    const handleCheckAddShelf = () => {
        const { isbn, info } = checkResult;
        setCheckResult(null);
        let lastShelf = '';
        try { lastShelf = localStorage.getItem('lastShelfId') || ''; } catch (e) {}
        setNewBook({ ...initialBookState, isbn, shelfId: shelves.some(s => s.id === lastShelf) ? lastShelf : '', title: info?.title || '', author: info?.author || '', totalPages: info?.totalPages || '', cover: info?.cover || '', tags: info?.tags || '' });
        setIsBookModalOpen(true);
    };

    // ---------- Gestopt & herlezen ----------
    const handleStopReading = async (e) => {
        if (e) e.preventDefault();
        const b = selectedBook;
        const fields = { status: 'gestopt', stoppedAt: new Date().toISOString(), stoppedReason: stopReason.trim() };
        await updateDoc(doc(db, 'artifacts', appId, 'users', b._ownerUid || user.uid, 'books', b.id), fields);
        setSelectedBook({ ...b, ...fields });
        setStopFormOpen(false); setStopReason('');
        logActivity('stopped_book', { title: b.title });
        showToast(`"${b.title}" staat als gestopt. Je kan altijd verder lezen.`);
    };
    const handleResumeReading = async () => {
        const b = selectedBook;
        const fields = { status: null, stoppedAt: null, stoppedReason: '' };
        await updateDoc(doc(db, 'artifacts', appId, 'users', b._ownerUid || user.uid, 'books', b.id), fields);
        setSelectedBook({ ...b, ...fields });
        showToast('Fijn, je leest weer verder!');
    };
    const handleReread = async () => {
        const b = selectedBook;
        const entry = { finishedAt: b.finishedAt || new Date().toISOString(), rating: b.rating || 0, review: b.review || '' };
        const fields = { reads: [...(b.reads || []), entry], pagesRead: 0, finishedAt: null, rating: 0, review: '', status: null };
        await updateDoc(doc(db, 'artifacts', appId, 'users', b._ownerUid || user.uid, 'books', b.id), fields);
        setSelectedBook({ ...b, ...fields });
        logActivity('reread_book', { title: b.title });
        showToast(`Veel plezier met "${b.title}", voor de ${fields.reads.length + 1}e keer!`);
    };

    const handleDueDateToCalendar = (b) => {
        const lib = allLibraries.find(l => l.id === b.borrowedLibraryId);
        const ics = makeDueDateIcs(b, b.borrowedDueDate, lib ? lib.name : b.borrowedPerson);
        downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), `terugbrengen-${(b.title || 'boek').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`);
        showToast('Open het bestand om de herinnering in je agenda te zetten.', 'info');
    };

    // Snel pagina's bijtellen vanuit "Nu aan het lezen"
    const handleQuickProgress = async (book, add) => {
        const ownerUid = book._ownerUid || user.uid;
        const total = parseInt(book.totalPages) || 0;
        const current = parseInt(book.pagesRead) || 0;
        const newPages = total > 0 ? Math.min(total, current + add) : current + add;
        if (newPages === current) return;
        const fields = progressFields(book, newPages);
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', book.id), fields);
        syncClubProgress(book, newPages);
        const todayStr = getTodayString();
        await setDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'readingLog', `${todayStr}_${book.id}`), { date: todayStr, bookId: book.id, title: book.title, cover: coverForLog(book.cover), pages: newPages }, { merge: true });
        logActivity('read_pages', { title: book.title, pagesRead: newPages });
        showToast(fields.finishedAt ? `"${book.title}" uitgelezen! 🎉` : `+${newPages - current} ${book.format === 'audio' ? 'min.' : "pagina's"} bij "${book.title}"`);
    };

    const openBook = (book, tab = 'overzicht') => {
        setIsWhatNextOpen(false);
        setCheckResult(null);
        setStopFormOpen(false); setStopReason('');
        setSelectedBook(book);
        setBookModalTab(tab);
    };

    // ---------- Back-up & export ----------
    const stripInternal = (arr) => arr.map(({ _owner, _ownerUid, ...rest }) => rest);
    const handleExportJson = () => {
        const data = {
            app: 'BoekenPlank', version: CHANGELOG[0].version, exportedAt: new Date().toISOString(),
            user: { name: userData?.name, email: userData?.email },
            books: stripInternal(myBooks), shelves: stripInternal(myShelves), libraries: stripInternal(myLibraries),
            readingLog: stripInternal(myLogs), stats: myStats,
        };
        downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `boekenplank-backup-${getTodayString()}.json`);
        showToast(`Back-up gedownload (${myBooks.length} boeken).`);
    };

    const handleExportCsv = () => {
        const shelfName = (id) => id === 'wishlist' ? 'Wensenlijst' : (myShelves.find(s => s.id === id)?.name || '');
        const rows = myBooks.map(b => ({
            Title: b.title || '', Author: b.author || '', ISBN13: b.isbn || '', 'Number of Pages': b.totalPages || 0,
            'Pages Read': b.pagesRead || 0, 'My Rating': b.rating || 0, 'My Review': b.review || '',
            Bookshelves: b.tags || '', Shelf: shelfName(b.shelfId), Format: b.format || 'fysiek',
            Series: b.seriesName || '', 'Series Number': b.seriesNumber || '',
            'Date Added': b.addedAt ? b.addedAt.slice(0, 10) : '', 'Date Read': b.finishedAt ? b.finishedAt.slice(0, 10) : '',
        }));
        downloadBlob(new Blob(['\ufeff' + Papa.unparse(rows)], { type: 'text/csv;charset=utf-8' }), `boekenplank-boeken-${getTodayString()}.csv`);
        showToast(`CSV met ${rows.length} boeken gedownload.`);
    };

    // Zet een back-up terug: alleen items die nu ontbreken worden opnieuw aangemaakt (niets wordt overschreven)
    const handleRestoreBackup = (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = null;
        if (!file || !user) return;
        const reader = new FileReader();
        reader.onload = () => {
            let data;
            try { data = JSON.parse(reader.result); } catch (e) { showToast('Dit is geen geldig back-upbestand.', 'error'); return; }
            if (!data || data.app !== 'BoekenPlank' || !Array.isArray(data.books)) { showToast('Dit is geen BoekenPlank-back-up.', 'error'); return; }
            const groups = [['shelves', myShelves], ['libraries', myLibraries], ['books', myBooks], ['readingLog', myLogs]];
            const missing = groups.map(([col, existing]) => [col, (data[col] || []).filter(it => it && it.id && !existing.some(e => e.id === it.id))]);
            const total = missing.reduce((n, [, items]) => n + items.length, 0);
            if (total === 0) { showToast('Alles uit deze back-up staat al in je bibliotheek.', 'info'); return; }
            requestConfirm(`${total} ontbrekende items terugzetten uit de back-up van ${(data.exportedAt || '').slice(0, 10)}? Bestaande boeken worden niet aangepast.`, async () => {
                try {
                    for (const [col, items] of missing) {
                        for (const { id, ...rest } of items) {
                            await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, col, id), rest);
                        }
                    }
                    showToast(`${total} items teruggezet.`);
                } catch (e) { console.error(e); showToast('Terugzetten mislukt.', 'error'); }
            });
        };
        reader.readAsText(file);
    };

    const handleShareYear = async (payload) => {
        setIsSharingYear(true);
        try {
            const blob = await makeYearImage(payload);
            const filename = `mijn-leesjaar-${payload.year}.png`;
            const file = new File([blob], filename, { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({ files: [file], title: `Mijn leesjaar ${payload.year}` }).catch(() => {});
            } else {
                downloadBlob(blob, filename);
                showToast('Jaaroverzicht gedownload.');
            }
        } catch (e) { console.error(e); showToast('Jaaroverzicht maken mislukt.', 'error'); }
        setIsSharingYear(false);
    };

    const handleSaveReadingGoal = async (e) => {
        e.preventDefault();
        const goal = parseInt(goalInput);
        if (!user || isNaN(goal) || goal < 0) return;
        await setDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'profile', statsDocId), { readingGoals: { ...(myStats.readingGoals || {}), [statsYear]: goal } }, { merge: true });
        setGoalInput('');
        showToast(`Leesdoel voor ${statsYear} ingesteld op ${goal} boeken!`);
    };

    const handleUpdateBookDetails = async (e) => {
        e.preventDefault(); if (!activeUserId || !editBookData.id) return;
        const ownerUid = editBookData._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', editBookData.id), { 
            title: editBookData.title, 
            author: editBookData.author, 
            isbn: normalizeIsbn(editBookData.isbn) || cleanIsbn(editBookData.isbn),
            cover: editBookData.cover || '', 
            tags: editBookData.tags || '', 
            format: editBookData.format || 'fysiek',
            seriesName: editBookData.seriesName || '',
            seriesNumber: editBookData.seriesNumber || '',
            totalPages: parseInt(editBookData.totalPages) || 0, 
            shelfId: editBookData.shelfId,
            isBorrowed: editBookData.isBorrowed || false,
            borrowedLibraryId: editBookData.borrowedLibraryId || '',
            borrowedPerson: editBookData.borrowedPerson || '',
            borrowedStartDate: editBookData.borrowedStartDate || '',
            borrowedDueDate: editBookData.borrowedDueDate || ''
        });
        logActivity('edit_book', { title: editBookData.title });
        setSelectedBook(p => ({...p, ...editBookData})); setIsEditingBook(false);
        showToast("Boekgegevens succesvol bijgewerkt!");
    };

    const handleUpdateProgress = async (e) => {
        e.preventDefault(); if (!activeUserId || !selectedBook) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        const bookRef = doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id);
        const newPages = parseInt(selectedBook.pagesRead) || 0;
        const orig = books.find(b => b.id === selectedBook.id) || selectedBook;
        const fields = progressFields(orig, newPages);
        await updateDoc(bookRef, fields);
        syncClubProgress(orig, newPages);
        const mins = Math.max(0, Math.min(1440, parseInt(progressMinutes) || 0));
        
        if (newPages > (parseInt(orig?.pagesRead) || 0) || mins > 0) {
            const todayStr = getTodayString();
            await setDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'readingLog', `${todayStr}_${selectedBook.id}`), { date: todayStr, bookId: selectedBook.id, title: selectedBook.title, cover: coverForLog(selectedBook.cover), pages: newPages, ...(mins > 0 ? { minutes: increment(mins) } : {}) }, { merge: true });
        }
        setProgressMinutes('');
        
        logActivity('read_pages', { title: selectedBook.title, pagesRead: newPages });
        setSelectedBook(p => ({...p, ...fields}));
        showToast(fields.finishedAt ? "Gefeliciteerd, boek uitgelezen! 🎉" : "Leesvoortgang opgeslagen!");
    };
    
    const handleUpdateReview = async () => {
        if (!activeUserId || !selectedBook) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), { rating: selectedBook.rating || 0, review: selectedBook.review || '' });
        logActivity('add_review', { title: selectedBook.title });
        showToast("Jouw beoordeling is opgeslagen!");
    };

    const handleOcrPhoto = async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = null;
        if (!file) return;
        if (!navigator.onLine && !window.Tesseract) { showToast('Tekstherkenning moet de eerste keer online geladen worden.', 'error'); return; }
        setOcrState({ busy: true, progress: 0, label: 'Tekstherkenning laden...', done: false });
        try {
            const text = await readTextFromPhoto(file, (status, progress) => {
                const label = status === 'recognizing text' ? 'Tekst lezen...' : status.includes('load') || status.includes('initializ') ? 'Tekstherkenning laden...' : 'Bezig...';
                setOcrState(st => ({ ...st, label, progress: status === 'recognizing text' ? progress : Math.min(st.progress, 0.1) }));
            });
            if (!text) { setOcrState({ busy: false, progress: 0, label: '', done: false }); showToast('Geen tekst gevonden. Probeer een scherpere foto met meer licht.', 'info'); return; }
            setNewNote(n => ({ ...n, type: 'quote', text: n.text ? `${n.text}\n${text}` : text }));
            setOcrState({ busy: false, progress: 1, label: '', done: true });
        } catch (err) {
            console.error(err);
            setOcrState({ busy: false, progress: 0, label: '', done: false });
            showToast('Tekstherkenning mislukt. Controleer je internetverbinding en probeer opnieuw.', 'error');
        }
    };

    const handleAddNote = async (e) => {
        e.preventDefault();
        if (!activeUserId || !selectedBook || !newNote.text) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        const updatedNotes = [...(selectedBook.notes || []), { ...newNote, date: new Date().toISOString(), id: Date.now().toString() }];
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), { notes: updatedNotes });
        setSelectedBook({...selectedBook, notes: updatedNotes});
        
        logActivity('add_note', { title: selectedBook.title });
        setNewNote({ text: '', type: 'quote' });
        showToast("Notitie succesvol toegevoegd!");
    };

    const handleDeleteNote = async (noteId) => {
        if (!activeUserId || !selectedBook) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        requestConfirm("Weet je zeker dat je deze notitie wilt verwijderen?", async () => {
            const updatedNotes = (selectedBook.notes || []).filter(n => n.id !== noteId);
            await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), { notes: updatedNotes });
            logActivity('delete_note', { title: selectedBook.title });
            setSelectedBook({...selectedBook, notes: updatedNotes});
            showToast("Notitie verwijderd.", "info");
        });
    };

    const handleLendBook = async (e) => {
        e.preventDefault();
        if (!activeUserId || !selectedBook || !lendData.name) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), { lentTo: lendData.name, lentDate: lendData.date });
        setSelectedBook({...selectedBook, lentTo: lendData.name, lentDate: lendData.date});
        
        logActivity('lend_book', { title: selectedBook.title, to: lendData.name });
        setLendData({ name: '', date: getTodayString() });
        showToast(`Boek uitgeleend aan ${lendData.name}!`);
    };

    const handleReturnBook = async () => {
        if (!activeUserId || !selectedBook) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), { lentTo: null, lentDate: null });
        logActivity('return_book', { title: selectedBook.title });
        setSelectedBook({...selectedBook, lentTo: null, lentDate: null});
        showToast("Boek is weer terug!");
    };

    const handleDeleteBook = async () => {
        if (!activeUserId || !selectedBook) return;
        const ownerUid = selectedBook._ownerUid || user.uid;
        requestConfirm(`Weet je zeker dat je "${selectedBook.title}" wilt verwijderen?`, async () => {
            await deleteDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id)); 
            logActivity('delete_book', { title: selectedBook.title });
            setSelectedBook(null);
            showToast("Boek definitief verwijderd.", "info");
        });
    };

    const handleDeleteShelf = async (shelfId, shelfName, ownerUid) => {
         if (!activeUserId) return;
         const targetUid = ownerUid || user.uid;
         const shelfBooks = books.filter(b => b.shelfId === shelfId);
         if(shelfBooks.length > 0) { requestConfirm(`Let op: Er zitten nog ${shelfBooks.length} boeken in "${shelfName}". Verwijder of verplaats deze eerst!`, () => {}); return; }
         requestConfirm(`Schap "${shelfName}" definitief verwijderen?`, async () => { 
             await deleteDoc(doc(db, 'artifacts', appId, 'users', targetUid, 'shelves', shelfId)); 
             logActivity('delete_shelf', { name: shelfName });
             showToast("Schap definitief verwijderd.", "info");
         });
    };

    const handleMoveShelf = async (index, direction) => {
        if (!activeUserId) return;
        const sortedMyShelves = [...myShelves].sort((a, b) => (a.order || 0) - (b.order || 0));
        if (index + direction < 0 || index + direction >= sortedMyShelves.length) return;
        
        const temp = sortedMyShelves[index];
        sortedMyShelves[index] = sortedMyShelves[index + direction];
        sortedMyShelves[index + direction] = temp;
        
        for (let i = 0; i < sortedMyShelves.length; i++) {
            if (sortedMyShelves[i].order !== i) {
                await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'shelves', sortedMyShelves[i].id), { order: i });
            }
        }
    };

    const onDragStartBook = (e, bookId) => {
        if(isDragMode) e.dataTransfer.setData('bookId', bookId);
    };

    const onDropBookToShelf = async (e, shelfId) => {
        if(!isDragMode || !activeUserId) return;
        const bookId = e.dataTransfer.getData('bookId');
        if (bookId) {
            const book = books.find(b => b.id === bookId);
            if(!book) return;
            const ownerUid = book._ownerUid || user.uid;
            await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', bookId), { shelfId });
            logActivity('move_book', { title: book.title });
            setIsDragMode(false); 
            showToast("Boek succesvol verplaatst!");
        }
    };

    const handleShareShelfSubmit = async (e) => {
        e.preventDefault();
        setShareShelfData(p => ({...p, loading: true, msg: ''}));
        try {
            let targetUid = null;
            allUsers.forEach(d => { if (d.email.toLowerCase() === shareShelfData.email.toLowerCase()) targetUid = d.uid; });
            if (!targetUid) return setShareShelfData(p => ({...p, loading: false, msg: 'Gebruiker niet gevonden in het systeem.'}));
            if (targetUid === user.uid) return setShareShelfData(p => ({...p, loading: false, msg: 'Je kunt dit niet met jezelf delen.'}));
            const shelfToCopy = shelves.find(s => s.id === shareShelfData.shelfId);
            if (shelfToCopy.sharedWith && shelfToCopy.sharedWith.some(s => s.uid === targetUid)) {
                return setShareShelfData(p => ({...p, loading: false, msg: 'Dit schap is al gedeeld met deze gebruiker.'}));
            }
            const newShelfRef = await addDoc(collection(db, 'artifacts', appId, 'users', targetUid, 'shelves'), { name: `${shelfToCopy.name} (Gedeeld)`, description: `Gedeeld door ${userData.name}. ${shelfToCopy.description || ''}`, order: 99, createdAt: new Date().toISOString() });
            const booksToCopy = books.filter(b => b.shelfId === shareShelfData.shelfId);
            for (const b of booksToCopy) {
                const { id, _owner, _ownerUid, ...bookData } = b; // FIX: interne velden niet mee kopiëren
                await addDoc(collection(db, 'artifacts', appId, 'users', targetUid, 'books'), { ...bookData, shelfId: newShelfRef.id, addedAt: new Date().toISOString() });
            }
            const currentShared = shelfToCopy.sharedWith || [];
            await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'shelves', shareShelfData.shelfId), { sharedWith: [...currentShared, { uid: targetUid, email: shareShelfData.email, targetShelfId: newShelfRef.id }] });
            
            logActivity('share_shelf', { name: shelfToCopy.name, to: shareShelfData.email });
            setShareShelfData({ isOpen: false, shelfId: '', shelfName: '', email: '', loading: false, msg: '' });
            showToast(`Schap succesvol gedeeld met ${shareShelfData.email}!`);
        } catch (err) { setShareShelfData(p => ({...p, loading: false, msg: 'Fout bij het delen.'})); }
    };

    const handleRevokeShare = async (shelfId, shareObj) => {
        requestConfirm(`Toegang intrekken voor ${shareObj.email}? Dit verwijdert het schap en de boeken bij deze gebruiker.`, async () => {
            try {
                await deleteDoc(doc(db, 'artifacts', appId, 'users', shareObj.uid, 'shelves', shareObj.targetShelfId));
                const targetBooksSnap = await getDocs(collection(db, 'artifacts', appId, 'users', shareObj.uid, 'books'));
                await Promise.all(targetBooksSnap.docs.filter(b => b.data().shelfId === shareObj.targetShelfId).map(b => deleteDoc(doc(db, 'artifacts', appId, 'users', shareObj.uid, 'books', b.id))));
                const shelf = shelves.find(s => s.id === shelfId);
                const newSharedWith = (shelf.sharedWith || []).filter(s => s.uid !== shareObj.uid);
                await updateDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'shelves', shelfId), { sharedWith: newSharedWith });
                showToast(`Schap wordt niet meer gedeeld met ${shareObj.email}.`, "info");
            } catch (err) {}
        });
    };

    const toggleAdminRole = async (targetUid, currentRole) => {
        if(!userData || userData.role !== 'admin') return;
        const newRole = currentRole === 'admin' ? 'user' : 'admin';
        requestConfirm(`Wil je de rol wijzigen naar ${newRole}?`, async () => { 
            await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'users', targetUid), { role: newRole }); 
        });
    };

    const handleRetroactiveLog = async (e) => {
        e.preventDefault(); if (!activeUserId || !calendarLogData.bookId) return;
        const book = books.find(b => b.id === calendarLogData.bookId); if (!book) return;
        const targetUid = book._ownerUid || user.uid;

        const newPages = parseInt(calendarLogData.pagesRead);
        if (!isNaN(newPages) && newPages !== parseInt(book.pagesRead)) {
            const fields = progressFields(book, newPages);
            if (fields.finishedAt) fields.finishedAt = new Date(calendarLogData.dateStr + 'T12:00:00').toISOString();
            await updateDoc(doc(db, 'artifacts', appId, 'users', targetUid, 'books', book.id), fields);
            syncClubProgress(book, newPages);
        }

        await setDoc(doc(db, 'artifacts', appId, 'users', targetUid, 'readingLog', `${calendarLogData.dateStr}_${book.id}`), { date: calendarLogData.dateStr, bookId: book.id, title: book.title, cover: coverForLog(book.cover), ...(!isNaN(newPages) ? { pages: newPages } : {}) }, { merge: true });
        
        logActivity('read_pages', { title: book.title });
        setCalendarLogData({ isOpen: false, dateStr: '', bookId: '', pagesRead: '' });
        showToast("Leessessie en voortgang opgeslagen in je kalender!");
    };

    const handleDeleteLog = async (logId, ownerUid) => {
        if (!activeUserId) return;
        const targetUid = ownerUid || user.uid;
        requestConfirm("Weet je zeker dat je dit boek van deze dag wilt verwijderen?", async () => {
            await deleteDoc(doc(db, 'artifacts', appId, 'users', targetUid, 'readingLog', logId));
            logActivity('delete_log', {});
            showToast("Log succesvol verwijderd uit de kalender.", "info");
        });
    };

    const handleUndoLogReading = async () => {
        if (!activeUserId) return;
        requestConfirm("Heb je je vergist en wil je de lees-streak van vandaag ongedaan maken?", async () => {
            const todayStr = getTodayString();
            const logsToDelete = myLogs.filter(log => log.date === todayStr);
            for (const log of logsToDelete) {
                await deleteDoc(doc(db, 'artifacts', appId, 'users', user.uid, 'readingLog', log.id));
            }
            logActivity('undo_read', {});
            showToast("Lees-streak geannuleerd.", "info");
        });
    };

    const handleFileUpload = (event) => {
        const file = event.target.files[0];
        if (!file || !activeUserId) return;
        setIsImporting(true);
        
        Papa.parse(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const rows = results.data;
                setImportStats({ total: rows.length, current: 0 });
                
                let importedShelfId = '';
                const existingShelf = myShelves.find(s => s.name.toLowerCase() === 'geïmporteerd' || s.name.toLowerCase() === 'imported');
                if (existingShelf) {
                    importedShelfId = existingShelf.id;
                } else {
                    try {
                        const newShelfRef = await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'shelves'), {
                            name: 'Geïmporteerd', description: 'Boeken toegevoegd via CSV import', color: 'bg-blue-500', order: myShelves.length, createdAt: new Date().toISOString()
                        });
                        importedShelfId = newShelfRef.id;
                    } catch(e) {
                        console.error("Fout bij aanmaken schap", e);
                        setIsImporting(false);
                        return;
                    }
                }

                for (let i = 0; i < rows.length; i++) {
                    const row = rows[i];
                    
                    const title = row['Title'] || row['titel'] || row['Boektitel'] || row['book_title'] || 'Onbekend Boek';
                    const author = row['Author'] || row['Auteur'] || row['author_name'] || 'Onbekende Auteur';
                    const isbn = row['ISBN13'] || row['ISBN'] || row['isbn'] || '';
                    const totalPagesStr = row['Number of Pages'] || row['Pages'] || row['Pagina\'s'] || row['pages'] || '0';
                    const totalPages = parseInt(String(totalPagesStr).replace(/[^0-9]/g, '')) || 0;
                    
                    const ratingStr = row['My Rating'] || row['Rating'] || row['rating'] || '0';
                    const rating = parseInt(ratingStr) || 0;
                    const review = row['My Review'] || row['Review'] || row['review'] || '';
                    
                    const tags = row['Bookshelves'] || row['Tags'] || row['genres'] || '';

                    const cleanedIsbn = normalizeIsbn(isbn) || cleanIsbn(isbn);
                    await addDoc(collection(db, 'artifacts', appId, 'users', user.uid, 'books'), {
                        title,
                        author,
                        isbn: cleanedIsbn,
                        totalPages,
                        pagesRead: rating > 0 ? totalPages : 0,
                        rating,
                        review,
                        shelfId: importedShelfId,
                        notes: [],
                        cover: '',
                        tags: String(tags).replace(/,/g, ', '),
                        format: 'fysiek',
                        addedAt: new Date().toISOString()
                    });
                    
                    setImportStats({ total: rows.length, current: i + 1 });
                }
                
                logActivity('import_csv', { count: rows.length });
                setIsImporting(false);
                showToast(`Import gelukt: ${rows.length} boeken. Tip: gebruik "Ontbrekende kaften zoeken" in Beheer.`);
                switchTab('schappen');
            },
            error: (err) => {
                alert("Er is een fout opgetreden bij het lezen van het bestand.");
                setIsImporting(false);
            }
        });
        
        event.target.value = null;
    };

    const switchTab = (tab) => { setActiveTab(tab); setIsMobileMenuOpen(false); setSearchQuery(''); setIsDragMode(false); setTitleSuggestions([]); setApiLimitError(false); setViewingPublicUser(null); };

    if (loading) return <div className="flex h-screen items-center justify-center bg-stone-100"><div className="animate-spin text-amber-600"><BookOpen size={48} /></div></div>;
    if (dbError) return <div className="flex-1 bg-stone-100 flex items-center justify-center p-4 min-h-screen"><div className="bg-white rounded-3xl p-8 max-w-md w-full text-center border-2 border-red-500"><h3>Database Fout</h3><button onClick={() => window.location.reload()} className="mt-4 bg-stone-900 text-white font-bold py-2 px-4 rounded-xl">Herladen</button></div></div>;
    if (!user) return (
        <div className="flex-1 bg-stone-100 flex items-center justify-center p-5 min-h-[100dvh]">
            <div className="w-full max-w-sm text-center">
                {/* Drie kaften in een waaier */}
                <div className="relative h-48 mb-10" aria-hidden="true">
                    <div className="book-cover absolute left-1/2 top-4 w-28 aspect-[2/3] -translate-x-[95%] -rotate-12 bg-gradient-to-br from-stone-600 to-stone-800"></div>
                    <div className="book-cover absolute left-1/2 top-4 w-28 aspect-[2/3] -translate-x-[5%] rotate-12 bg-gradient-to-br from-orange-500 to-red-600"></div>
                    <div className="book-cover absolute left-1/2 top-0 w-32 aspect-[2/3] -translate-x-1/2 brand-tile flex items-center justify-center"><Library className="text-white" size={44} strokeWidth={1.75} /></div>
                </div>
                <h1 className="text-5xl font-extrabold text-stone-800">BoekenPlank</h1>
                <p className="text-lg text-stone-500 mt-3 mb-10">Je boeken, je voortgang en je leeslijst op één plek.</p>
                <button onClick={handleLogin} className="w-full bg-white border border-stone-200 hover:border-stone-400 text-stone-800 font-bold py-4 px-6 rounded-2xl shadow-lg flex items-center justify-center gap-3">
                    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    Inloggen met Google
                </button>
                <p className="text-xs text-stone-500 mt-4">Je bibliotheek wordt veilig bewaard en staat op al je toestellen.</p>
            </div>
        </div>
    );
    if (!userData) return <div className="flex-1 bg-stone-100 flex items-center justify-center p-4 min-h-screen"><div className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl"><h2 className="text-2xl font-black text-stone-800 mb-2">Welkom! 🎉</h2><form onSubmit={handleCreateProfile}><div className="mb-4"><label>Naam</label><input required value={profileForm.name} onChange={e=>setProfileForm({...profileForm, name: e.target.value})} className="w-full border-2 p-2 rounded-xl" /></div><div className="mb-4"><label>E-mail</label><input required type="email" value={profileForm.email} onChange={e=>setProfileForm({...profileForm, email: e.target.value})} className="w-full border-2 p-2 rounded-xl" /></div><button type="submit" className="w-full bg-amber-500 text-white font-bold py-3 rounded-xl">Start!</button></form></div></div>;

    const calculateDynamicStreak = () => {
        if (Object.keys(myLogsByDate).length === 0) return 0;
        let streak = 0;
        const today = new Date();
        let checkDate = new Date(today);
        
        if (!myLogsByDate[toDateString(checkDate)]) {
            checkDate.setDate(checkDate.getDate() - 1);
            if (!myLogsByDate[toDateString(checkDate)]) {
                return 0; 
            }
        }
        
        while (myLogsByDate[toDateString(checkDate)]) {
            streak++;
            checkDate.setDate(checkDate.getDate() - 1);
        }
        return streak;
    };
    const currentStreak = calculateDynamicStreak();

    // Dubbel-check bij het toevoegen van een boek (op ISBN of exacte titel)
    const duplicateOfNew = (() => {
        if (!isBookModalOpen) return null;
        const isbn = normalizeIsbn(newBook.isbn);
        const title = (newBook.title || '').trim().toLowerCase();
        if (!isbn && title.length < 2) return null;
        return books.find(b => (isbn && normalizeIsbn(b.isbn) === isbn) || (title && (b.title || '').trim().toLowerCase() === title)) || null;
    })();

    // Kaft voor kalender: logs met een eigen foto bewaren geen kaft, dus via het boek opzoeken
    const coverByBookId = books.reduce((acc, b) => { if (b.cover) acc[b.id] = b.cover; return acc; }, {});
    const logCover = (log) => log.cover || coverByBookId[log.bookId] || null;

    const enableNotifications = async () => {
        if (!('Notification' in window)) {
            showToast("Je apparaat/browser ondersteunt geen push-notificaties.", "error");
            return;
        }
        try {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                setNotificationsAllowed(true);
                sendNotification("Succes! 🎉", "Notificaties staan nu aan voor BoekenPlank.");
                showToast("Notificaties succesvol ingeschakeld!");
            } else {
                showToast("Notificaties zijn geweigerd via browserinstellingen.", "error");
            }
        } catch (err) {
            showToast("Kon geen toestemming vragen.", "error");
        }
    };

    // Kalender: 
    const allLogsByDate = readingLogs.reduce((acc, log) => { 
        if (!acc[log.date]) acc[log.date] = []; 
        acc[log.date].push(log); 
        return acc; 
    }, {});

    const isBookFinished = (b) => b.totalPages > 0 && parseInt(b.pagesRead) >= parseInt(b.totalPages);
    
    let baseBooks = books;
    if (activeTab === 'wensenlijst') {
        baseBooks = books.filter(b => b.shelfId === 'wishlist');
    } else if (activeTab === 'gelezen') {
        baseBooks = books.filter(b => isBookFinished(b) && b.shelfId !== 'wishlist');
    } else {
        baseBooks = books.filter(b => b.shelfId !== 'wishlist');
    }

    const q = searchQuery.toLowerCase().trim();
    const qIsbn = cleanIsbn(searchQuery);
    const filteredBooks = baseBooks.filter(b => 
        !q ||
        (b.title || '').toLowerCase().includes(q) || 
        (b.author && b.author.toLowerCase().includes(q)) ||
        (b.seriesName && b.seriesName.toLowerCase().includes(q)) ||
        (b.tags && b.tags.toLowerCase().includes(q)) ||
        (qIsbn.length >= 4 && b.isbn && String(b.isbn).includes(qIsbn))
    ).filter(b => {
        if (tagFilter && !(b.tags || '').split(',').map(t => t.trim().toLowerCase()).includes(tagFilter)) return false;
        if (formatFilter !== 'alle' && (b.format || 'fysiek') !== formatFilter) return false;
        if (statusFilter === 'ongelezen' && (isBookFinished(b) || isStopped(b) || (parseInt(b.pagesRead) || 0) > 0)) return false;
        if (statusFilter === 'bezig' && (isBookFinished(b) || isStopped(b) || !((parseInt(b.pagesRead) || 0) > 0))) return false;
        if (statusFilter === 'gelezen' && !isBookFinished(b)) return false;
        if (statusFilter === 'gestopt' && !isStopped(b)) return false;
        return true;
    });
    const tagCounts = baseBooks.reduce((acc, b) => { (b.tags || '').split(',').map(t => t.trim()).filter(Boolean).forEach(t => { const k = t.toLowerCase(); acc[k] = acc[k] || { label: t, n: 0 }; acc[k].n++; }); return acc; }, {});
    const topTags = Object.entries(tagCounts).sort((a, b) => b[1].n - a[1].n).slice(0, 14);
    const filtersActive = !!tagFilter || statusFilter !== 'alle' || formatFilter !== 'alle';

    const processedBooks = [...filteredBooks].sort((a, b) => {
        if (sortOption === 'az') return (a.title || '').localeCompare(b.title || '');
        if (sortOption === 'za') return (b.title || '').localeCompare(a.title || '');
        
        const dateA = new Date(a.addedAt || 0).getTime();
        const dateB = new Date(b.addedAt || 0).getTime();
        
        if (sortOption === 'newest') return dateB - dateA;
        if (sortOption === 'oldest') return dateA - dateB;
        if (sortOption === 'author') return (a.author || '').localeCompare(b.author || '') || (a.title || '').localeCompare(b.title || '');
        if (sortOption === 'rating') return (b.rating || 0) - (a.rating || 0);
        if (sortOption === 'progress') {
            const pa = a.totalPages > 0 ? a.pagesRead / a.totalPages : 0;
            const pb = b.totalPages > 0 ? b.pagesRead / b.totalPages : 0;
            return pb - pa;
        }
        return 0;
    });

    const dueSoon = books.filter(b => {
        if (!b.isBorrowed || !b.borrowedDueDate) return false;
        const days = Math.round((new Date(b.borrowedDueDate + 'T12:00:00') - new Date(getTodayString() + 'T12:00:00')) / DAY_MS);
        return days >= 0 && days <= 3;
    });
    let reactionsSeenAt = '';
    try { reactionsSeenAt = localStorage.getItem(`reactionsSeen_${user.uid}`) || ''; } catch (e) {}
    const reactionsToMe = reactions.filter(r => r.toUid === user.uid && r.fromUid !== user.uid);
    const reactionsToMeNew = activeTab === 'vrienden' ? 0 : reactionsToMe.filter(r => (r.createdAt || '') > reactionsSeenAt).length;

    const currentlyReading = books
        .filter(b => b.shelfId !== 'wishlist' && !isBookFinished(b) && !isStopped(b) && (parseInt(b.pagesRead) || 0) > 0)
        .sort((a, b) => {
            const la = myLogs.filter(l => l.bookId === a.id).map(l => l.date).sort().pop() || '';
            const lb = myLogs.filter(l => l.bookId === b.id).map(l => l.date).sort().pop() || '';
            return lb.localeCompare(la);
        });

    const calYear = currentMonthDate.getFullYear();
    const calMonth = currentMonthDate.getMonth();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    let firstDayIndex = new Date(calYear, calMonth, 1).getDay() - 1;
    if (firstDayIndex === -1) firstDayIndex = 6;
    const monthNames = ["Januari", "Februari", "Maart", "April", "Mei", "Juni", "Juli", "Augustus", "September", "Oktober", "November", "December"];
    
    const renderCalendarDays = () => {
        let days = [];
        for (let i = 0; i < firstDayIndex; i++) {
            days.push(<div key={`empty-${i}`} className="h-24 sm:h-32 bg-stone-50 rounded-xl border border-stone-100 opacity-50"></div>);
        }
        for (let day = 1; day <= daysInMonth; day++) {
            const dateStr = toDateString(new Date(calYear, calMonth, day));
            const dayLogs = allLogsByDate[dateStr] || [];
            const isCurrentDay = dateStr === todayStr;
            const hasRead = dayLogs.length > 0;

            days.push(
                <div key={day} onClick={() => setCalendarLogData({ isOpen: true, dateStr: dateStr, bookId: '', pagesRead: '' })} className={`h-24 sm:h-32 p-2 rounded-xl border relative cursor-pointer hover:bg-amber-50 transition-colors overflow-hidden ${isCurrentDay ? 'border-amber-500 bg-amber-50/50 shadow-sm' : 'border-stone-200 bg-white'}`}>
                    <div className="flex justify-between items-start">
                        <span className={`text-sm font-bold ${isCurrentDay ? 'text-amber-600' : 'text-stone-500'}`}>{day}</span>
                        {hasRead && <Flame size={14} className="text-orange-500" />}
                    </div>
                    <div className="absolute top-7 left-1 right-1 bottom-1 flex gap-1 overflow-x-auto hide-scrollbar items-end">
                        {dayLogs.map((log, idx) => (
                            <div key={idx} className={`w-8 h-12 sm:w-10 sm:h-14 flex-shrink-0 rounded shadow-sm overflow-hidden border ${log._owner ? 'border-purple-400 bg-purple-50 relative' : 'border-stone-300 bg-stone-200'}`}>
                                {logCover(log) ? <img src={logCover(log)} className="w-full h-full object-cover" title={log.title}/> : <Book size={16} className="m-auto text-stone-400 mt-3"/>}
                                {log._owner && <div className="absolute bottom-0 inset-x-0 bg-purple-600 text-white text-[6px] font-bold text-center leading-none py-0.5 truncate">{log._owner}</div>}
                            </div>
                        ))}
                    </div>
                </div>
            );
        }
        return days;
    };

    const renderWeeklyStreak = () => {
        const today = new Date();
        const currentDayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - currentDayIndex + (streakWeekOffset * 7));

        const days = [];
        for(let i=0; i<7; i++) {
            const d = new Date(startOfWeek);
            d.setDate(startOfWeek.getDate() + i);
            const dStr = toDateString(d);
            const hasRead = allLogsByDate[dStr] ? true : false;
            const dayName = d.toLocaleDateString('nl-NL', {weekday: 'short'});
            const shortDate = `${d.getDate()}/${d.getMonth() + 1}`; 
            
            days.push(
                <div key={i} className="flex flex-col items-center gap-1 md:gap-3 min-w-[28px] sm:min-w-[32px] md:min-w-[70px]">
                    <div className={`w-7 h-7 md:w-16 md:h-16 rounded-full flex items-center justify-center transition-all ${hasRead ? 'bg-orange-100 shadow-sm md:shadow-md' : 'bg-stone-100 border border-stone-200'}`}>
                        {hasRead ? <Flame className="w-4 h-4 md:w-8 md:h-8 text-orange-500" /> : <span className="text-[10px] md:text-xl text-stone-400 font-bold">{dayName.charAt(0)}</span>}
                    </div>
                    <div className="flex flex-col items-center">
                        <span className="text-[9px] md:text-sm text-stone-500 font-bold uppercase leading-none">{dayName}</span>
                        <span className="text-[8px] md:text-xs text-stone-400 font-medium leading-none mt-1 md:mt-2">{shortDate}</span>
                    </div>
                </div>
            );
        }
        
        return (
            <div className="flex items-center gap-1 sm:gap-2 md:gap-6 w-full lg:w-auto mt-2 lg:mt-0 bg-stone-50 p-2 md:p-5 rounded-xl md:rounded-3xl border border-stone-100 shadow-sm">
                <button onClick={() => setStreakWeekOffset(p => p - 1)} className="p-1 md:p-3 text-stone-400 hover:text-stone-800 bg-white rounded-full shadow-sm transition"><ChevronLeft className="w-4 h-4 md:w-8 md:h-8"/></button>
                <div className="flex gap-1.5 sm:gap-2 md:gap-6 justify-between flex-1 lg:flex-none">{days}</div>
                <button onClick={() => setStreakWeekOffset(p => p + 1)} disabled={streakWeekOffset >= 0} className={`p-1 md:p-3 transition rounded-full shadow-sm ${streakWeekOffset >= 0 ? 'bg-stone-100 text-stone-300 cursor-not-allowed' : 'bg-white text-stone-400 hover:text-stone-800'}`}><ChevronRight className="w-4 h-4 md:w-8 md:h-8"/></button>
            </div>
        );
    };

    const displayCommunityUsers = allUsers.filter(u => {
        if (u.uid === user.uid) return false; 
        if (userData.role === 'admin') return true; 
        return u.allowedCopiers && u.allowedCopiers.includes(userData.email.toLowerCase());
    });

    const sortedShelvesForDisplay = [
        ...[...myShelves].sort((a, b) => (a.order || 0) - (b.order || 0)),
        ...[...impShelves].sort((a, b) => (a.order || 0) - (b.order || 0))
    ];

    return (
        <div className="flex flex-col bg-stone-100 h-[100dvh] overflow-hidden relative">
            
            <div className="w-full flex flex-col z-30 flex-shrink-0">
                <div className="md:hidden bg-stone-900 text-white px-4 py-3 flex items-center justify-between shadow-md" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
                    <div className="flex items-center gap-2 min-w-0"><BrandMark size={26} />{activeProfileObj ? <span className={`text-sm font-bold text-white px-2.5 py-1 rounded-full truncate ${activeProfileObj.color}`}>{activeProfileObj.name}</span> : <span className="font-extrabold text-lg tracking-tight whitespace-nowrap">Boeken<span className="text-amber-500">Plank</span></span>}</div>
                    <div className="flex items-center gap-2">
                        <button onClick={() => setCheckScanOpen(true)} className="flex items-center gap-1.5 text-xs font-bold text-white bg-white/5 border border-white/15 px-3 py-2 rounded-full whitespace-nowrap" aria-label="Heb ik dit al?"><ScanSearch size={14}/> Heb ik dit?</button>
                        <button onClick={() => setIsWhatNextOpen(true)} className="flex items-center justify-center text-amber-400 bg-white/5 border border-amber-500/30 w-9 h-9 rounded-full flex-shrink-0" aria-label="Wat lees ik hierna?" title="Wat lees ik hierna?"><Sparkles size={16}/></button>
                    </div>
                </div>
            </div>

            <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
                {isMobileMenuOpen && (
                    <div className="fixed inset-0 bg-black/60 z-40 md:hidden backdrop-blur-sm transition-opacity" onClick={() => setIsMobileMenuOpen(false)}></div>
                )}

                <nav className={`fixed inset-y-0 left-0 z-40 bg-stone-900 text-stone-100 flex flex-col shadow-2xl transform transition-all duration-300 md:relative md:translate-x-0 ${isMobileMenuOpen ? 'translate-x-0 w-72' : '-translate-x-full w-72'} ${isDesktopCollapsed ? 'md:w-20' : 'md:w-72'}`}>
                    <div className="p-6 pb-2 border-b border-white/10">
                        <div className="flex justify-between items-center mb-6">
                            {!isDesktopCollapsed && (
                                <div className="flex items-center gap-3"><BrandMark size={34} /><h1 className="text-2xl font-extrabold">Boeken<span className="text-amber-500">Plank</span></h1></div>
                            )}
                            {isDesktopCollapsed && (
                                <div className="w-full flex flex-col items-center gap-4">
                                    <BrandMark size={30} />
                                    <button className="hidden md:block text-stone-400 hover:text-white bg-stone-800 rounded-full p-1.5 transition" onClick={() => setIsDesktopCollapsed(false)}>
                                        <ChevronRight size={16} />
                                    </button>
                                </div>
                            )}
                            {!isDesktopCollapsed && (
                                <button className="hidden md:block text-stone-400 hover:text-white p-1 transition" onClick={() => setIsDesktopCollapsed(true)}>
                                    <ChevronLeft size={24} />
                                </button>
                            )}
                            <button className="md:hidden text-stone-400 hover:text-white" onClick={() => setIsMobileMenuOpen(false)}><X size={24} /></button>
                        </div>
                        
                        <div className={`flex flex-col gap-2 mb-4 bg-black/20 rounded-2xl border ${impersonatedUser ? 'border-purple-500 shadow-[0_0_15px_rgba(168,85,247,0.2)]' : 'border-white/10'} ${isDesktopCollapsed ? 'p-2 justify-center' : 'p-3'}`}>
                            <div className="flex items-center gap-3 cursor-pointer hover:bg-stone-800 p-1 -m-1 rounded-xl transition-colors" onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}>
                                <div className="relative rounded-full bg-gradient-to-tr from-stone-600 to-stone-500 flex items-center justify-center font-bold border-2 border-stone-700 flex-shrink-0 w-10 h-10 text-lg mx-auto md:mx-0 overflow-hidden">
                                    {activeProfileObj ? (
                                        <span className={`absolute inset-0 rounded-full flex items-center justify-center text-white ${activeProfileObj.color}`}>{activeProfileObj.name.charAt(0).toUpperCase()}</span>
                                    ) : user?.photoURL ? (
                                        <img src={user.photoURL} alt="Profiel" className="w-full h-full object-cover" />
                                    ) : (
                                        userData.name.charAt(0).toUpperCase()
                                    )}
                                    {impersonatedUser && <div className="absolute -top-1 -right-1 w-3 h-3 bg-purple-500 rounded-full border-2 border-stone-800 z-10"></div>}
                                </div>
                                {!isDesktopCollapsed && (
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-sm truncate text-white">{activeProfileObj ? activeProfileObj.name : userData.name}</p>
                                        <p className="text-xs text-stone-400 truncate">{activeProfileObj ? `Profiel van ${userData.name}` : userData.role === 'admin' ? 'Beheerder' : 'Gebruiker'}</p>
                                    </div>
                                )}
                                {!isDesktopCollapsed && (
                                    <ChevronDown size={16} className={`text-stone-400 transition-transform flex-shrink-0 ${isProfileMenuOpen ? 'rotate-180' : ''}`} />
                                )}
                            </div>
                            
                            {isProfileMenuOpen && !isDesktopCollapsed && (
                                <div className="mt-2 pt-2 border-t border-stone-700/50 flex flex-col gap-1 animate-fade-in">
                                    <p className="text-[11px] font-semibold text-stone-500 pl-2 mb-0.5">Profielen</p>
                                    {[{ id: 'main', name: userData.name, color: 'bg-stone-500' }, ...profileList].map(p => (
                                        <button key={p.id} onClick={() => switchProfile(p.id)} className={`flex items-center gap-2.5 w-full text-left text-sm p-2 rounded-lg transition-colors ${currentProfile === p.id ? 'bg-white/10 text-white font-bold' : 'text-stone-300 hover:text-white hover:bg-stone-700'}`}>
                                            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0 ${p.color}`}>{p.name.charAt(0).toUpperCase()}</span>
                                            <span className="truncate flex-1">{p.name}{p.id === 'main' ? ' (jij)' : ''}</span>
                                            {currentProfile === p.id && <Check size={14} className="text-amber-400"/>}
                                        </button>
                                    ))}
                                    <button onClick={() => { switchTab('beheer'); setIsProfileMenuOpen(false); }} className="flex items-center gap-2.5 w-full text-left text-xs text-stone-400 hover:text-white p-2 rounded-lg"><UserPlus size={14}/> Profiel toevoegen of beheren</button>
                                    <div className="border-t border-stone-700/50 my-1"></div>
                                    {userData.role === 'admin' && !activeProfileObj && (
                                        <div className="mb-2">
                                            <label className="text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1 block pl-2">Systeem Admin</label>
                                            <select
                                                value={activeUserId || user.uid}
                                                onChange={(e) => {
                                                    const uid = e.target.value;
                                                    if (uid === user.uid) setImpersonatedUser(null);
                                                    else setImpersonatedUser(allUsers.find(u => u.uid === uid));
                                                }}
                                                className="w-full bg-stone-900 border border-stone-600 text-white rounded-lg px-2 py-1.5 outline-none text-xs font-bold cursor-pointer hover:border-amber-500 transition-colors"
                                            >
                                                <option value={user.uid}>Mijn Eigen Account</option>
                                                <optgroup label="Andere Gebruikers">
                                                    {allUsers.filter(u => u.uid !== user.uid).map(u => (
                                                        <option key={u.uid} value={u.uid}>{u.name}</option>
                                                    ))}
                                                </optgroup>
                                            </select>
                                        </div>
                                    )}
                                    {userData.role === 'admin' && !activeProfileObj && (
                                        <button onClick={() => { switchTab('admin'); setIsProfileMenuOpen(false); }} className="flex items-center gap-3 w-full text-left text-sm text-stone-300 hover:text-white hover:bg-stone-700 p-2 rounded-lg transition-colors">
                                            <Shield size={16}/> Systeem Admin
                                        </button>
                                    )}
                                    <button onClick={() => { switchTab('beheer'); setIsProfileMenuOpen(false); }} className="flex items-center gap-3 w-full text-left text-sm text-stone-300 hover:text-white hover:bg-stone-700 p-2 rounded-lg transition-colors">
                                        <Settings size={16}/> Beheer & Instellingen
                                    </button>
                                    <button onClick={handleLogout} className="flex items-center gap-3 w-full text-left text-sm text-red-400 hover:text-red-300 hover:bg-stone-700/50 p-2 rounded-lg transition-colors">
                                        <LogOut size={16}/> Uitloggen
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="p-6 flex-1 overflow-y-auto hide-scrollbar flex flex-col">
                        <div className="flex flex-col gap-2 flex-1">
                            {!isDesktopCollapsed ? <p className="text-xs font-semibold text-stone-500 mb-1 ml-2">Bibliotheek</p> : <div className="h-4"></div>}
                            <button onClick={() => switchTab('alle')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'alle' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Alle Boeken" : ""}>
                                <BookOpen size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Alle Boeken</span>}
                            </button>
                            <button onClick={() => switchTab('schappen')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'schappen' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Schappen" : ""}>
                                <Library size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Schappen</span>}
                            </button>
                            
                            {!isDesktopCollapsed ? <p className="text-xs font-semibold text-stone-500 mb-1 ml-2 mt-4">Mijn Lijsten</p> : <div className="h-4"></div>}
                            <button onClick={() => switchTab('wensenlijst')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'wensenlijst' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Wensenlijst" : ""}>
                                <BookmarkPlus size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Wensenlijst</span>}
                            </button>
                            <button onClick={() => switchTab('reeksen')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'reeksen' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Reeksen" : ""}>
                                <Layers size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Reeksen</span>}
                            </button>
                            <button onClick={() => switchTab('aanraders')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'aanraders' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Aanraders" : ""}>
                                <ThumbsUp size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Aanraders</span>}
                            </button>
                            <button onClick={() => switchTab('gelezen')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'gelezen' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Gelezen" : ""}>
                                <CheckCircle2 size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Gelezen</span>}
                            </button>
                            <button onClick={() => switchTab('kalender')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'kalender' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Kalender" : ""}>
                                <CalendarDays size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Kalender</span>}
                            </button>
                            <button onClick={() => switchTab('statistieken')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'statistieken' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Statistieken" : ""}>
                                <BarChart3 size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Statistieken</span>}
                            </button>
                            <button onClick={() => switchTab('uitdagingen')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'uitdagingen' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Badges" : ""}>
                                <Trophy size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Badges</span>}
                            </button>

                            {!isDesktopCollapsed ? <p className="text-xs font-semibold text-stone-500 mb-1 ml-2 mt-4">Community</p> : <div className="h-4"></div>}
                            <button onClick={() => switchTab('ontdekken')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'ontdekken' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Ontdekken" : ""}>
                                <Users size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Ontdekken</span>}
                            </button>
                            <button onClick={() => switchTab('vrienden')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'vrienden' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Vrienden" : ""}>
                                <Heart size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap flex-1 flex items-center justify-between">Vrienden{reactionsToMeNew > 0 && <span className="bg-amber-500 text-white text-[10px] font-bold rounded-full px-1.5">{reactionsToMeNew}</span>}</span>}
                            </button>
                            <button onClick={() => switchTab('leesclubs')} className={`flex items-center py-3 rounded-xl transition-all font-medium ${isDesktopCollapsed ? 'justify-center px-0 mx-2' : 'gap-3 px-4'} nav-item ${activeTab === 'leesclubs' ? 'is-active' : ''}`} title={isDesktopCollapsed ? "Leesclubs" : ""}>
                                <MessageCircle size={20} className="flex-shrink-0"/>
                                {!isDesktopCollapsed && <span className="whitespace-nowrap">Leesclubs</span>}
                            </button>
                        </div>
                        <div className="mt-6 pt-4 border-t border-white/10 flex flex-col items-center justify-center gap-1 pb-2">
                            {!isDesktopCollapsed && <p className="text-xs font-bold text-stone-600">© Copyright by Jaider</p>}
                            <button onClick={() => switchTab('changelog')} className={`text-[10px] font-bold text-stone-500 hover:text-amber-500 transition-colors flex items-center gap-1 ${activeTab === 'changelog' ? 'text-amber-500' : ''}`}>
                                v{CHANGELOG[0].version}
                            </button>
                        </div>
                    </div>
                </nav>

                <main className="flex-1 overflow-y-auto bg-stone-100 p-4 md:p-10 pb-32 md:pb-16 relative z-0">
                    <div className="max-w-7xl mx-auto">
                        
                        {!isOnline && (
                            <div className="bg-stone-800 text-white rounded-2xl px-4 py-3 mb-4 flex items-center gap-3 text-sm font-semibold" role="status">
                                <WifiOff size={18} className="text-amber-400 flex-shrink-0"/> Je bent offline. Je kan gewoon verder werken; wijzigingen worden doorgestuurd zodra je weer verbinding hebt.
                            </div>
                        )}

                        {dueSoon.length > 0 && (activeTab === 'schappen' || activeTab === 'alle') && (
                            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-4 mb-4 flex flex-col sm:flex-row sm:items-center gap-3">
                                <div className="flex-1">
                                    <p className="font-bold text-orange-800">Binnenkort terugbrengen</p>
                                    <p className="text-sm text-orange-700">{dueSoon.map(b => `${b.title} (${formatShortDate(new Date(b.borrowedDueDate + 'T12:00:00'))})`).join(', ')}</p>
                                </div>
                                <button onClick={() => openBook(dueSoon[0])} className="text-xs bg-white border border-orange-200 text-orange-800 px-3 py-2 rounded-lg font-bold self-start sm:self-auto">Bekijk</button>
                            </div>
                        )}

                        {/* WAARSCHUWINGEN BANNER */}
                        {(overdueFriends.length > 0 || overdueLibrary.length > 0) && (activeTab === 'schappen' || activeTab === 'alle') && (
                            <div className="bg-red-50 border border-red-200 rounded-3xl p-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-4 shadow-sm animate-fade-in">
                                <div className="bg-red-100 p-3 rounded-full text-red-600 flex-shrink-0"><AlertCircle size={24}/></div>
                                <div className="flex-1">
                                    <h4 className="text-red-800 font-bold mb-1">Let op: Boeken zijn te laat!</h4>
                                    {overdueFriends.length > 0 && <p className="text-red-600 text-sm">Je hebt {overdueFriends.length} boek(en) al langer dan 30 dagen uitgeleend aan vrienden.</p>}
                                    {overdueLibrary.length > 0 && <p className="text-red-600 text-sm">Je hebt {overdueLibrary.length} bibliotheekboek(en) die al binnengebracht moesten zijn!</p>}
                                </div>
                            </div>
                        )}

                        {(activeTab === 'schappen' || activeTab === 'alle' || activeTab === 'wensenlijst' || activeTab === 'gelezen') && (
                            <div className="mb-8">
                                <div className="bg-white rounded-3xl p-4 sm:p-5 mb-8 shadow-sm border border-stone-200/60 flex flex-col lg:flex-row items-center justify-start gap-4 lg:gap-6 overflow-hidden">
                                    <div className="flex items-start gap-4 shrink-0 w-full lg:w-auto min-w-0">
                                        <div className="bg-orange-100 border border-orange-200 p-3 rounded-2xl mt-1 shrink-0">
                                            <Flame className={`${hasReadToday ? 'text-orange-500 animate-pulse' : 'text-stone-400'}`} size={28} />
                                        </div>
                                        <div className="flex flex-col flex-1 lg:flex-none">
                                            <p className="text-sm text-stone-500 font-semibold">Dagen op rij gelezen</p>
                                            <p className="text-5xl md:text-8xl font-bold text-stone-800 leading-none tracking-tight mt-1">
                                                {currentStreak} 
                                                <span className="text-base md:text-3xl text-stone-400 font-medium tracking-normal ml-1">dagen</span>
                                            </p>
                                            
                                            {hasReadToday && (
                                                <button onClick={() => handleUndoLogReading()} className="hidden lg:flex mt-4 w-fit px-3 py-2 rounded-xl items-center gap-1.5 font-bold transition-all shadow-sm text-xs bg-green-50 text-green-700 border border-green-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200">
                                                    <CheckCircle2 size={14} className="shrink-0"/>
                                                    <span className="whitespace-nowrap">Gelezen Vandaag</span>
                                                    <span className="text-stone-400 font-normal underline hover:text-red-500 whitespace-nowrap">(Uitvinken)</span>
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    
                                    <div className="hidden sm:block w-px h-16 md:h-32 bg-stone-200 mx-2 shrink-0"></div>
                                    
                                    <div className="w-full lg:flex-1 overflow-x-auto pb-1 sm:pb-0 hide-scrollbar flex justify-start lg:justify-center">
                                        {renderWeeklyStreak()}
                                    </div>
                                    
                                    <div className="w-full lg:hidden flex justify-end mt-2 lg:mt-0">
                                        {hasReadToday && (
                                            <button onClick={() => handleUndoLogReading()} className="w-full px-3 py-2 rounded-xl flex items-center justify-center gap-2 font-bold transition-all shadow-sm text-sm bg-green-50 text-green-700 border border-green-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200">
                                                <CheckCircle2 size={16} className="shrink-0"/> <span className="whitespace-nowrap">Gelezen Vandaag</span> <span className="text-[10px] text-stone-400 ml-1 font-normal underline whitespace-nowrap">(Uitvinken)</span>
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-col gap-4 mb-6">
                                    <h2 className="text-3xl sm:text-5xl font-bold text-stone-800">
                                        {activeTab === 'schappen' ? 'Mijn Schappen' : activeTab === 'wensenlijst' ? 'Mijn Wensenlijst' : activeTab === 'gelezen' ? 'Gelezen Boeken' : 'Alle Boeken'}
                                    </h2>
                                    <div className="flex w-full flex-wrap items-center gap-2 sm:gap-3">
                                        <div className="relative flex-1 basis-full sm:basis-auto min-w-[200px]">
                                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-stone-400" size={16} />
                                            <input type="text" placeholder="Zoek boek of auteur..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-9 pr-4 py-2 rounded-xl border border-stone-200 focus:border-amber-500 outline-none text-sm bg-white" />
                                        </div>

                                        <div className="relative flex items-center bg-white border border-stone-200 rounded-xl px-3 shadow-sm hover:border-amber-400 transition-colors">
                                            <Filter className="text-stone-400 mr-1" size={16} />
                                            <select value={sortOption} onChange={(e) => setSortOption(e.target.value)} className="py-2 pr-2 outline-none text-sm text-stone-700 font-bold bg-transparent cursor-pointer">
                                                <option value="az">A-Z</option>
                                                <option value="za">Z-A</option>
                                                <option value="newest">Nieuwste</option>
                                                <option value="oldest">Oudste</option>
                                                <option value="author">Auteur</option>
                                                <option value="progress">Voortgang</option>
                                                <option value="rating">Beoordeling</option>
                                            </select>
                                        </div>

                                        {activeTab === 'schappen' && (
                                            <button onClick={() => setIsDragMode(!isDragMode)} disabled={!!impersonatedUser} className={`flex justify-center items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all shadow-sm text-sm border-2 ${isDragMode ? 'bg-amber-100 border-amber-500 text-amber-800 animate-pulse' : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'} ${impersonatedUser ? 'opacity-50 cursor-not-allowed' : ''}`}>
                                                <Move size={16} /> {isDragMode ? 'Slepen Klaar' : 'Slepen aanzetten'}
                                            </button>
                                        )}
                                        <button onClick={() => setIsWhatNextOpen(true)} className="hidden md:flex justify-center items-center gap-2 bg-white border border-stone-200 hover:border-stone-400 text-stone-700 px-4 py-2 rounded-xl font-bold transition-all shadow-sm text-sm"><Sparkles size={16} /> Wat nu?</button>
                                        <button onClick={() => setCheckScanOpen(true)} className="hidden md:flex justify-center items-center gap-2 bg-white border border-stone-200 hover:border-stone-400 text-stone-700 px-4 py-2 rounded-xl font-bold transition-all shadow-sm text-sm" title="Scan een boek om te zien of je het al hebt"><ScanSearch size={16} /> Heb ik dit al?</button>
                                        <button onClick={() => openAddBookModal(true)} className="hidden md:flex justify-center items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl font-bold transition-all shadow-md text-sm"><ScanBarcode size={16} /> Scan</button>
                                        <button onClick={() => openAddBookModal(false)} className="flex justify-center items-center gap-2 bg-stone-800 hover:bg-stone-900 text-white px-3 sm:px-4 py-2 rounded-xl font-bold transition-all shadow-md text-sm ml-auto sm:ml-0" aria-label="Boek toevoegen"><Plus size={16} /> <span className="hidden sm:inline">Boek</span></button>
                                    </div>
                                    {/* Filters: status, formaat, genre/tag */}
                                    <div className="flex gap-2 overflow-x-auto hide-scrollbar -mx-4 px-4 md:mx-0 md:px-0 pb-1" role="group" aria-label="Filters">
                                        {activeTab !== 'gelezen' && activeTab !== 'wensenlijst' && [['alle', 'Alles'], ['ongelezen', 'Ongelezen'], ['bezig', 'Bezig'], ['gelezen', 'Gelezen'], ['gestopt', 'Gestopt']].map(([k, l]) => (
                                            <button key={k} onClick={() => setStatusFilter(k)} aria-pressed={statusFilter === k} className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${statusFilter === k ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'}`}>{l}</button>
                                        ))}
                                        <select value={formatFilter} onChange={e => setFormatFilter(e.target.value)} aria-label="Formaat" className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border outline-none ${formatFilter !== 'alle' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-stone-600 border-stone-200'}`}>
                                            <option value="alle">Elk formaat</option>
                                            <option value="fysiek">Papier</option>
                                            <option value="ebook">E-book</option>
                                            <option value="audio">Audioboek</option>
                                        </select>
                                        {topTags.length > 0 && <span className="flex-shrink-0 w-px bg-stone-200 mx-1" aria-hidden="true"></span>}
                                        {topTags.map(([k, t]) => (
                                            <button key={k} onClick={() => setTagFilter(tagFilter === k ? '' : k)} aria-pressed={tagFilter === k} className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border flex items-center gap-1 ${tagFilter === k ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'}`}><Tag size={11}/> {t.label} <span className="opacity-60">{t.n}</span></button>
                                        ))}
                                        {filtersActive && <button onClick={() => { setTagFilter(''); setStatusFilter('alle'); setFormatFilter('alle'); }} className="flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-bold text-stone-500 hover:text-stone-800 flex items-center gap-1"><X size={12}/> Wis filters</button>}
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'schappen' && (
                            <div className="space-y-8 sm:space-y-12">
                                {sortedShelvesForDisplay.length === 0 ? (
                                    <div className="text-center py-16 bg-white rounded-3xl border-2 border-stone-200 border-dashed"><Library className="text-stone-400 mx-auto mb-4" size={48}/><h3 className="text-2xl font-bold mb-4">Geen schappen</h3><button onClick={() => switchTab('beheer')} className="bg-stone-900 text-white px-6 py-3 rounded-xl font-bold">Ga naar Beheer</button></div>
                                ) : (
                                    sortedShelvesForDisplay.map(shelf => {
                                        const isExpanded = expandedShelves.includes(shelf.id);
                                        const shelfBooks = processedBooks.filter(b => b.shelfId === shelf.id);
                                        if (searchQuery && shelfBooks.length === 0) return null;
                                        
                                        return (
                                            <div 
                                                key={shelf.id} 
                                                className={`bg-white rounded-3xl p-5 shadow-md relative overflow-hidden transition-all ${isDragMode ? 'border-2 border-dashed border-amber-400 bg-amber-50/30' : 'border border-stone-200/60'}`}
                                                onDragOver={(e) => isDragMode && e.preventDefault()}
                                                onDrop={(e) => onDropBookToShelf(e, shelf.id)}
                                            >
                                                {!isDragMode && <div className={`absolute top-0 left-0 w-3 h-full ${shelf.color || 'bg-amber-500'}`}></div>}
                                                
                                                <div 
                                                    className={`border-stone-100 flex justify-between items-center pl-2 ${isExpanded ? 'mb-4 border-b pb-2' : ''} ${!isDragMode ? 'cursor-pointer group' : ''}`}
                                                    onClick={() => !isDragMode && toggleShelf(shelf.id)}
                                                >
                                                    <div>
                                                        <h3 className="text-2xl font-black flex items-center gap-3">
                                                            {shelf.name} 
                                                            <span className="text-sm text-stone-500 bg-stone-100 px-3 py-1 rounded-full">{shelfBooks.length}</span>
                                                            {shelf._owner && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-md font-bold whitespace-nowrap hidden sm:inline-block">👤 Van {shelf._owner}</span>}
                                                        </h3>
                                                        {shelf._owner && <span className="text-xs bg-purple-100 text-purple-700 px-2 py-1 rounded-md font-bold whitespace-nowrap sm:hidden mt-2 inline-block">👤 Van {shelf._owner}</span>}
                                                        
                                                        {shelf.description && isExpanded && <p className="text-sm text-stone-500 mt-2 font-medium bg-stone-50 p-2 rounded-lg inline-block border border-stone-100">{shelf.description}</p>}
                                                        {shelf.tags && isExpanded && (
                                                            <div className="flex flex-wrap gap-1 mt-2">
                                                                {shelf.tags.split(',').map(tag => tag.trim()).filter(Boolean).map((tag, i) => (
                                                                    <span key={i} className="bg-stone-100 text-stone-600 px-2 py-1 rounded border border-stone-200 text-[10px] font-bold flex items-center gap-1"><Tag size={10}/> {tag}</span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                    {!isDragMode && (
                                                        <button className="p-2 bg-stone-50 group-hover:bg-stone-100 rounded-full text-stone-400 transition-colors">
                                                            {isExpanded ? <ChevronUp size={24}/> : <ChevronDown size={24}/>}
                                                        </button>
                                                    )}
                                                </div>
                                                
                                                {isExpanded && (
                                                    shelfBooks.length === 0 ? (
                                                        <div className={`p-8 text-center rounded-xl border-2 border-dashed ${isDragMode ? 'border-amber-300 bg-amber-50' : 'border-stone-200'}`}>
                                                            <p className="text-stone-400 font-bold">{isDragMode ? 'Laat boek hier los!' : 'Geen boeken in dit schap.'}</p>
                                                        </div>
                                                    ) : (
                                                        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-x-3 gap-y-5">
                                                            <BookList books={shelfBooks} onSelect={(b) => openBook(b)} isDragMode={isDragMode} onDragStart={onDragStartBook} allLibraries={allLibraries} />
                                                        </div>
                                                    )
                                                )}
                                            </div>
                                        );
                                    })
                                )}
                            </div>
                        )}

                        {/* NU AAN HET LEZEN */}
                        {activeTab === 'alle' && !searchQuery && !filtersActive && currentlyReading.length > 0 && (
                            <section className="mb-8" aria-label="Nu aan het lezen">
                                <div className="flex items-baseline justify-between mb-3">
                                    <h3 className="text-2xl font-bold text-stone-800">Nu aan het lezen</h3>
                                    <button onClick={() => setIsWhatNextOpen(true)} className="text-sm font-bold text-amber-600 hover:text-amber-800 flex items-center gap-1"><Sparkles size={14}/> Wat lees ik hierna?</button>
                                </div>
                                <div className="flex gap-4 overflow-x-auto hide-scrollbar pb-2 -mx-4 px-4 md:mx-0 md:px-0 snap-x">
                                    {currentlyReading.map(book => {
                                        const pct = book.totalPages > 0 ? Math.min(100, Math.round((book.pagesRead / book.totalPages) * 100)) : 0;
                                        const unit = book.format === 'audio' ? 'min.' : 'p.';
                                        const step = book.format === 'audio' ? 15 : 10;
                                        return (
                                            <div key={book.id} className="snap-start flex-shrink-0 w-[85%] sm:w-[340px] bg-white border border-stone-200 rounded-2xl p-3 flex gap-3 shadow-sm">
                                                <button onClick={() => openBook(book)} className="w-20 aspect-[2/3] relative overflow-hidden book-cover bg-stone-200 flex-shrink-0 flex items-center justify-center" aria-label={`Open ${book.title}`}>
                                                    {book.cover ? <img src={book.cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <Book className="text-stone-400" size={22}/>}
                                                </button>
                                                <div className="flex-1 min-w-0 flex flex-col">
                                                    <button onClick={() => openBook(book)} className="text-left">
                                                        <p className="font-bold text-stone-800 leading-tight line-clamp-2">{book.title}</p>
                                                        <p className="text-xs text-stone-500 truncate mt-0.5">{book.author}</p>
                                                    </button>
                                                    <div className="mt-auto">
                                                        {(() => { const est = estimateFinish(book, book._ownerUid ? impLogs : myLogs); return est ? <p className="text-[11px] font-bold text-amber-600 mb-1 flex items-center gap-1"><Hourglass size={11}/> Uit rond {formatShortDate(est.date)}</p> : null; })()}
                                                        <div className="flex justify-between text-[11px] font-semibold text-stone-500 mb-1"><span>{book.pagesRead} / {book.totalPages || '?'} {unit}</span><span>{pct}%</span></div>
                                                        <div className="w-full bg-stone-200 rounded-full h-1.5 mb-2"><div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }}></div></div>
                                                        <div className="flex gap-1.5">
                                                            <button onClick={() => handleQuickProgress(book, step)} className="flex-1 bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-700 rounded-lg py-1.5 text-xs font-bold">+{step} {unit}</button>
                                                            <button onClick={() => handleQuickProgress(book, step * 3)} className="flex-1 bg-stone-100 hover:bg-stone-200 border border-stone-200 text-stone-700 rounded-lg py-1.5 text-xs font-bold">+{step * 3}</button>
                                                            <button onClick={() => openBook(book, 'leessessie')} className="bg-amber-500 hover:bg-amber-600 text-white rounded-lg px-2.5 py-1.5" title="Leessessie starten" aria-label="Leessessie starten"><Clock size={14}/></button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        )}

                        {(activeTab === 'alle' || activeTab === 'wensenlijst' || activeTab === 'gelezen') && (
                            processedBooks.length === 0 ? (
                                <div className="text-center py-14 px-6 bg-white rounded-3xl border border-stone-200">
                                    <BrandMark size={56} />
                                    <p className="text-xl font-bold text-stone-700 mt-4">{searchQuery ? 'Niets gevonden voor deze zoekopdracht.' : activeTab === 'wensenlijst' ? 'Je wensenlijst is nog leeg.' : activeTab === 'gelezen' ? 'Nog geen uitgelezen boeken.' : 'Je kast is nog leeg.'}</p>
                                    {!searchQuery && activeTab !== 'gelezen' && <button onClick={() => openAddBookModal(true)} className="mt-5 bg-amber-500 hover:bg-amber-600 text-white px-5 py-2.5 rounded-xl font-bold inline-flex items-center gap-2"><ScanBarcode size={18}/> Scan je eerste boek</button>}
                                </div>
                            ) : (
                                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-x-3 gap-y-5">
                                    <BookList books={processedBooks} onSelect={(b) => openBook(b)} allLibraries={allLibraries} />
                                </div>
                            )
                        )}

                        {activeTab === 'kalender' && (
                            <div className="max-w-4xl mx-auto space-y-6">
                                <div className="flex flex-col sm:flex-row justify-between items-center bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-stone-200/60 gap-4">
                                    <h2 className="text-2xl sm:text-3xl font-black flex items-center gap-3"><CalendarDays className="text-amber-500" size={32}/> Kalender</h2>
                                    <div className="flex items-center gap-2 sm:gap-4 w-full sm:w-auto justify-between sm:justify-end bg-stone-50 p-2 sm:p-0 rounded-xl sm:bg-transparent">
                                        <button onClick={() => setCurrentMonthDate(new Date(calYear, calMonth - 1, 1))} className="p-2 hover:bg-stone-200 sm:hover:bg-stone-100 rounded-full transition"><ChevronLeft size={24}/></button>
                                        <h3 className="text-lg sm:text-xl font-bold text-stone-800 w-32 sm:w-40 text-center truncate">{monthNames[calMonth]} {calYear}</h3>
                                        <button onClick={() => setCurrentMonthDate(new Date(calYear, calMonth + 1, 1))} className="p-2 hover:bg-stone-200 sm:hover:bg-stone-100 rounded-full transition"><ChevronRight size={24}/></button>
                                    </div>
                                </div>

                                <div className="bg-white p-3 sm:p-6 rounded-3xl shadow-sm border border-stone-200/60">
                                    <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2">
                                        {['Ma', 'Di', 'Wo', 'Do', 'Vr', 'Za', 'Zo'].map(d => (
                                            <div key={d} className="text-center font-bold text-stone-400 text-[10px] sm:text-xs uppercase tracking-wider">{d}</div>
                                        ))}
                                    </div>
                                    <div className="grid grid-cols-7 gap-1 sm:gap-3">
                                        {renderCalendarDays()}
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'ontdekken' && (
                            <div className="max-w-6xl mx-auto space-y-6">
                                {!viewingPublicUser ? (
                                    <>
                                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 gap-4">
                                            <div>
                                                <h2 className="text-3xl font-black text-stone-800 flex items-center gap-3"><Users className="text-amber-500"/> Ontdekken</h2>
                                                <p className="text-stone-500 font-medium">Bekijk boeken van andere gebruikers en kopieer ze naar jouw eigen schappen.</p>
                                            </div>
                                        </div>
                                        
                                        {displayCommunityUsers.length === 0 ? (
                                            <div className="bg-white rounded-3xl p-10 shadow-sm border border-stone-200 text-center">
                                                <Users size={48} className="text-stone-300 mx-auto mb-4"/>
                                                <h3 className="text-xl font-bold text-stone-700 mb-2">Geen gebruikers gevonden</h3>
                                                <p className="text-stone-500">Andere gebruikers moeten jouw e-mailadres toevoegen in hun privacy-instellingen voordat je hun boeken kunt bekijken.</p>
                                                {userData.role === 'admin' && <p className="text-amber-600 font-bold mt-2">Als Admin zie je normaal iedereen, maar blijkbaar is er nog niemand anders in de app.</p>}
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                                                {displayCommunityUsers.map(u => (
                                                    <div key={u.uid} onClick={() => setViewingPublicUser(u)} className="bg-white p-5 rounded-3xl shadow-sm border border-stone-200 hover:border-amber-400 hover:shadow-md transition-all cursor-pointer group">
                                                        <div className="flex items-center gap-4">
                                                            <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-stone-200 to-stone-300 flex items-center justify-center font-black text-xl text-stone-600 group-hover:scale-110 transition-transform">
                                                                {u.name.charAt(0).toUpperCase()}
                                                            </div>
                                                            <div>
                                                                <h4 className="font-bold text-lg text-stone-800">{u.name}</h4>
                                                                <p className="text-xs text-stone-500">Klik om boeken te bekijken</p>
                                                            </div>
                                                            <button onClick={(e) => { e.stopPropagation(); handleToggleFollow(u.uid); }} className={`ml-auto text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 ${(userData.following || []).includes(u.uid) ? 'bg-stone-100 text-stone-700 border border-stone-200' : 'bg-amber-500 text-white'}`}>{(userData.following || []).includes(u.uid) ? <><UserMinus size={13}/> Volgend</> : <><UserPlus size={13}/> Volgen</>}</button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <>
                                        <div className="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border border-stone-200 flex justify-between items-center mb-6">
                                            <div className="flex items-center gap-4">
                                                <button onClick={() => setViewingPublicUser(null)} className="p-2 bg-stone-100 hover:bg-stone-200 rounded-full transition"><ChevronLeft size={24}/></button>
                                                <div>
                                                    <h2 className="text-2xl font-black text-stone-800">Bibliotheek van {viewingPublicUser.name}</h2>
                                                    <p className="text-sm text-stone-500">Kies een boek om te kopiëren naar jouw eigen profiel.</p>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="space-y-8">
                                            {publicShelves.length === 0 ? (
                                                <div className="text-center py-10 bg-white rounded-3xl border border-stone-200">
                                                    <p className="text-stone-500 font-bold">Deze gebruiker heeft nog geen schappen.</p>
                                                </div>
                                            ) : (
                                                [...publicShelves].sort((a,b) => (a.order||0)-(b.order||0)).map(shelf => {
                                                    const shelfBooks = publicBooks.filter(b => b.shelfId === shelf.id);
                                                    if (shelfBooks.length === 0) return null;
                                                    return (
                                                        <div key={shelf.id} className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200 relative overflow-hidden">
                                                            <div className={`absolute top-0 left-0 w-2 h-full ${shelf.color || 'bg-amber-500'}`}></div>
                                                            <div className="mb-4 border-b border-stone-100 pb-2 pl-2">
                                                                <h3 className="text-2xl font-black flex items-center gap-3">{shelf.name} <span className="text-sm text-stone-500 bg-stone-100 px-3 py-1 rounded-full">{shelfBooks.length}</span></h3>
                                                            </div>
                                                            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3">
                                                                {shelfBooks.map(book => {
                                                                    const library = book.borrowedLibraryId && publicLibraries ? publicLibraries.find(l => l.id === book.borrowedLibraryId) : null;
                                                                    const badgeColor = library ? library.color : 'bg-blue-500';
                                                                    const badgeText = library ? library.name : (book.borrowedPerson ? `Van ${book.borrowedPerson}` : 'Geleend');
                                                                    return (
                                                                        <div key={book.id} className="group relative flex flex-col cursor-pointer transition-all hover:-translate-y-2" onClick={() => setCopyBookData({ isOpen: true, book: book, targetShelfId: '' })}>
                                                                            <div className="aspect-[2/3] bg-stone-200 book-cover overflow-hidden mb-2 relative">
                                                                                {book.cover ? <img src={book.cover} className="w-full h-full object-cover"/> : <div className="w-full h-full flex items-center justify-center bg-gradient-to-br"><Book className="text-stone-300"/></div>}
                                                                                
                                                                                {book.isBorrowed && (
                                                                                    <div className={`absolute top-1.5 left-1/2 transform -translate-x-1/2 text-white px-2 py-0.5 rounded-md shadow-md text-[8px] font-black tracking-widest uppercase z-10 flex items-center gap-1 whitespace-nowrap ${badgeColor}`}>
                                                                                        <ArrowDown size={10} strokeWidth={3}/> {badgeText}
                                                                                    </div>
                                                                                )}

                                                                                <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity backdrop-blur-sm">
                                                                                    <button className="bg-amber-500 text-white px-3 py-1.5 rounded-lg text-[10px] font-bold shadow-md flex items-center gap-1"><Copy size={12}/> Kopieer</button>
                                                                                </div>
                                                                            </div>
                                                                            <h4 className="font-bold text-[10px] sm:text-xs text-stone-800 leading-tight line-clamp-2">{book.title}</h4>
                                                                        </div>
                                                                    )
                                                                })}
                                                            </div>
                                                        </div>
                                                    )
                                                })
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}

                        {activeTab === 'beheer' && (
                            <div className="max-w-4xl mx-auto space-y-6">
                                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 gap-4">
                                    <div>
                                        <h2 className="text-3xl font-black text-stone-800">Beheer & Instellingen</h2>
                                        <p className="text-stone-500 font-medium">Beheer je lijsten en privacy-instellingen.</p>
                                    </div>
                                    <button onClick={() => setIsShelfModalOpen(true)} className="flex items-center gap-2 bg-amber-500 text-white px-5 py-3 rounded-xl font-bold shadow-lg w-full sm:w-auto justify-center"><Plus size={20} /> Nieuw Schap</button>
                                </div>
                                
                                {}
                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
                                    <div className="flex items-center gap-4">
                                        <div className="bg-amber-100 p-3 rounded-2xl text-amber-600"><BellRing size={24}/></div>
                                        <div>
                                            <h3 className="text-lg font-black text-stone-800">Systeem Notificaties</h3>
                                            <p className="text-sm text-stone-500">Ontvang push-notificaties (Voor iOS: vereist 'Zet op beginscherm').</p>
                                        </div>
                                    </div>
                                    <button onClick={enableNotifications} disabled={notificationsAllowed} className={`w-full sm:w-auto px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-sm transition-all min-w-[200px] ${notificationsAllowed ? 'bg-green-100 text-green-700 border border-green-200 cursor-not-allowed' : 'bg-stone-900 text-white hover:bg-stone-800 shadow-md'}`}>
                                        {notificationsAllowed ? <><CheckCircle2 size={18}/> Ingeschakeld</> : 'Aanzetten'}
                                    </button>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
                                    <div className="flex items-center gap-4">
                                        <div className="bg-stone-100 p-3 rounded-2xl text-stone-600">{darkMode ? <Moon size={24}/> : <Sun size={24}/>}</div>
                                        <div>
                                            <h3 className="text-lg font-black text-stone-800">Dark Mode Thema</h3>
                                            <p className="text-sm text-stone-500">Schakel om naar een donker kleurenschema voor in de avond.</p>
                                        </div>
                                    </div>
                                    <button onClick={() => setDarkMode(!darkMode)} className={`w-full sm:w-auto px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-sm transition-all min-w-[200px] ${darkMode ? 'bg-amber-500 text-white hover:bg-amber-600' : 'bg-stone-900 text-white hover:bg-stone-800 shadow-md'}`}>
                                        {darkMode ? <><Moon size={18}/> Donker Thema</> : <><Sun size={18}/> Licht Thema</>}
                                    </button>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6">
                                    <div className="flex items-center gap-3 mb-4">
                                        <div className="bg-blue-100 p-3 rounded-2xl text-blue-600"><Users size={24}/></div>
                                        <div>
                                            <h3 className="text-lg font-black text-stone-800">Vrienden & Toegang (Kopiëren)</h3>
                                            <p className="text-sm text-stone-500">Wie mag jouw boeken zien en kopiëren in het tabblad 'Ontdekken'?</p>
                                        </div>
                                    </div>
                                    
                                    <form onSubmit={handleAddAllowedUser} className="flex gap-2 mb-4">
                                        <input type="email" required value={allowEmailInput} onChange={e => setAllowEmailInput(e.target.value)} placeholder="E-mailadres van vriend..." className="flex-1 border-2 border-stone-200 rounded-xl px-4 py-2 bg-stone-50 outline-none focus:border-blue-400 font-medium"/>
                                        <button type="submit" className="bg-stone-900 text-white px-4 py-2 rounded-xl font-bold hover:bg-stone-800 shadow-sm">Toestaan</button>
                                    </form>

                                    <div className="space-y-2">
                                        {(!userData.allowedCopiers || userData.allowedCopiers.length === 0) ? (
                                            <p className="text-sm text-stone-400 font-medium p-3 border border-stone-100 rounded-xl bg-stone-50">Niemand heeft momenteel toegang tot jouw boeken.</p>
                                        ) : (
                                            userData.allowedCopiers.map((email, idx) => (
                                                <div key={idx} className="flex justify-between items-center bg-stone-50 border border-stone-200 p-3 rounded-xl">
                                                    <span className="font-bold text-stone-700">{email}</span>
                                                    <button onClick={() => handleRemoveAllowedUser(email)} className="text-xs text-red-500 font-bold hover:bg-red-100 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"><X size={14}/> Verwijder</button>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
                                    <div>
                                        <h3 className="text-lg font-black flex items-center gap-2 text-stone-800"><Upload size={18} className="text-amber-500"/> CSV Importeren</h3>
                                        <p className="text-sm text-stone-500 mt-1">Importeer boeken via een CSV bestand (bijv. van Bookshelf of Goodreads).</p>
                                    </div>
                                    <input type="file" accept=".csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                                    <button onClick={() => fileInputRef.current.click()} disabled={isImporting} className="w-full sm:w-auto bg-stone-900 text-white px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-md hover:bg-stone-800 disabled:opacity-50 min-w-[200px]">
                                        {isImporting ? <Loader2 className="animate-spin" size={18}/> : <FileUp size={18}/>} 
                                        {isImporting ? `Importeren... (${importStats.current}/${importStats.total})` : 'Kies .CSV Bestand'}
                                    </button>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6">
                                    <h3 className="text-lg font-black flex items-center gap-2 text-stone-800"><Users size={18} className="text-amber-500"/> Profielen</h3>
                                    <p className="text-sm text-stone-500 mt-1 mb-4">Maak een profiel voor je kinderen. Elk profiel heeft een eigen kast, wensenlijst, streak en badges, binnen jouw account. Wisselen doe je via je naam linksboven.</p>
                                    <div className="space-y-2 mb-4">
                                        {[{ id: 'main', name: userData.name, color: 'bg-stone-500' }, ...profileList].map(p => (
                                            <div key={p.id} className="flex items-center gap-3 bg-stone-50 border border-stone-200 rounded-xl p-2.5">
                                                <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold text-white flex-shrink-0 ${p.color}`}>{p.name.charAt(0).toUpperCase()}</span>
                                                <span className="font-bold text-stone-800 flex-1 truncate">{p.name}{p.id === 'main' ? ' (hoofdprofiel)' : ''}</span>
                                                {currentProfile === p.id ? <span className="text-xs font-bold text-amber-600">Actief</span> : <button onClick={() => switchProfile(p.id)} className="text-xs font-bold bg-white border border-stone-200 px-3 py-1.5 rounded-lg text-stone-700">Wissel</button>}
                                                {p.id !== 'main' && <button onClick={() => handleRemoveProfile(p)} className="text-red-500 p-1.5 rounded-lg hover:bg-red-50" aria-label={`Profiel ${p.name} verwijderen`}><Trash2 size={16}/></button>}
                                            </div>
                                        ))}
                                    </div>
                                    <form onSubmit={handleAddProfile} className="flex gap-2">
                                        <input value={newProfileName} onChange={e => setNewProfileName(e.target.value)} placeholder="Naam, bv. Noor" maxLength={30} className="flex-1 border-2 border-stone-200 rounded-xl px-3 py-2 bg-stone-50 outline-none text-sm" />
                                        <button type="submit" disabled={!newProfileName.trim()} className="bg-amber-500 text-white px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-1.5 disabled:opacity-50"><UserPlus size={16}/> Profiel toevoegen</button>
                                    </form>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6">
                                    <h3 className="text-lg font-black flex items-center gap-2 text-stone-800"><Save size={18} className="text-amber-500"/> Back-up & export</h3>
                                    <p className="text-sm text-stone-500 mt-1 mb-4">Download je volledige bibliotheek of zet een eerdere back-up terug. Terugzetten voegt alleen ontbrekende boeken toe; niets wordt overschreven.</p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <button onClick={handleExportJson} className="bg-stone-800 hover:bg-stone-900 text-white px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2"><FileUp size={16}/> Back-up downloaden</button>
                                        <button onClick={handleExportCsv} className="bg-white border border-stone-200 hover:border-stone-400 text-stone-700 px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2"><FileText size={16}/> Boeken als CSV</button>
                                        <input ref={restoreInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleRestoreBackup} />
                                        <button onClick={() => restoreInputRef.current.click()} className="bg-white border border-stone-200 hover:border-stone-400 text-stone-700 px-4 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2"><Upload size={16}/> Back-up terugzetten</button>
                                    </div>
                                </div>

                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60 mb-6 flex flex-col sm:flex-row justify-between items-center gap-4">
                                    <div>
                                        <h3 className="text-lg font-black flex items-center gap-2 text-stone-800"><Sparkles size={18} className="text-amber-500"/> Ontbrekende kaften zoeken</h3>
                                        <p className="text-sm text-stone-500 mt-1">{books.filter(b => !b.cover).length} boek(en) zonder kaft. We zoeken automatisch via ISBN of titel.</p>
                                    </div>
                                    <button onClick={handleFetchMissingCovers} disabled={coverFetch.running || books.filter(b => !b.cover).length === 0} className="w-full sm:w-auto bg-stone-900 text-white px-5 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-md hover:bg-stone-800 disabled:opacity-50 min-w-[200px]">
                                        {coverFetch.running ? <Loader2 className="animate-spin" size={18}/> : <ImagePlus size={18}/>}
                                        {coverFetch.running ? `Zoeken... (${coverFetch.current}/${coverFetch.total})` : 'Kaften zoeken'}
                                    </button>
                                </div>

                                <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-md border border-stone-200/60">
                                    <h3 className="text-lg font-black text-stone-800 mb-4 pl-2">Mijn Schappen</h3>
                                    <div className="space-y-4">
                                        {[...myShelves].sort((a,b) => (a.order||0)-(b.order||0)).map((shelf, index) => (
                                            <div key={shelf.id} className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 pl-6 bg-stone-50 rounded-2xl border border-stone-200 gap-4 transition-all hover:bg-stone-100 relative overflow-hidden">
                                                <div className={`absolute top-0 left-0 w-3 h-full ${shelf.color || 'bg-amber-500'}`}></div>
                                                <div className="flex items-center gap-4">
                                                    <div className="flex flex-col gap-1 hidden sm:flex">
                                                        <button onClick={() => handleMoveShelf(index, -1)} disabled={index === 0} className="text-stone-400 hover:text-amber-500 disabled:opacity-30"><ArrowUp size={18}/></button>
                                                        <button onClick={() => handleMoveShelf(index, 1)} disabled={index === myShelves.length - 1} className="text-stone-400 hover:text-amber-500 disabled:opacity-30"><ArrowDown size={18}/></button>
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-lg text-stone-800">{shelf.name}</p>
                                                        {shelf.description && <p className="text-xs text-stone-500 truncate max-w-xs">{shelf.description}</p>}
                                                        {shelf.tags && (
                                                            <div className="flex flex-wrap gap-1 mt-1">
                                                                {shelf.tags.split(',').map(tag => tag.trim()).filter(Boolean).map((tag, i) => (
                                                                    <span key={i} className="bg-white text-stone-500 px-1.5 py-0.5 rounded text-[10px] font-bold border border-stone-200">{tag}</span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-2 w-full sm:w-auto">
                                                    <div className="flex sm:hidden mr-auto gap-2">
                                                        <button onClick={() => handleMoveShelf(index, -1)} disabled={index === 0} className="p-2 bg-white rounded-lg border border-stone-200 text-stone-500 disabled:opacity-30"><ArrowUp size={16}/></button>
                                                        <button onClick={() => handleMoveShelf(index, 1)} disabled={index === myShelves.length - 1} className="p-2 bg-white rounded-lg border border-stone-200 text-stone-500 disabled:opacity-30"><ArrowDown size={16}/></button>
                                                    </div>
                                                    
                                                    {userData && userData.role === 'admin' && (
                                                        <button onClick={() => setAdminPushData({ isOpen: true, type: 'shelf', item: shelf, targetUid: '', targetShelfId: '', includeBooks: true })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-blue-100 border border-blue-200 text-blue-800 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-blue-200">
                                                            <SendToBack size={16}/> Push
                                                        </button>
                                                    )}

                                                    <button onClick={() => setShareShelfData({ isOpen: true, shelfId: shelf.id, shelfName: shelf.name, email: '', loading: false, msg: '' })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white border border-stone-200 text-stone-700 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-stone-100"><Share2 size={16}/> Deel / Push</button>
                                                    <button onClick={() => setEditShelfData({ isOpen: true, id: shelf.id, name: shelf.name, description: shelf.description || '', color: shelf.color || 'bg-amber-500', tags: shelf.tags || '' })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white border border-stone-200 text-stone-700 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-stone-100"><Edit3 size={16}/> Bewerk</button>
                                                    <button onClick={() => handleDeleteShelf(shelf.id, shelf.name, shelf._ownerUid)} className="p-2 text-red-500 hover:bg-red-50 rounded-xl"><Trash2 size={20}/></button>
                                                </div>
                                                
                                                {shelf.sharedWith && shelf.sharedWith.length > 0 && (
                                                    <div className="w-full mt-2 pt-3 border-t border-stone-200">
                                                        <p className="text-xs font-bold text-stone-500 uppercase tracking-wider mb-2">Gepushed naar:</p>
                                                        <div className="space-y-2">
                                                            {shelf.sharedWith.map((share, idx) => (
                                                                <div key={idx} className="flex justify-between items-center bg-white p-2 px-3 rounded-lg border border-stone-200">
                                                                    <span className="text-sm font-medium text-stone-700">{share.email}</span>
                                                                    <button onClick={() => handleRevokeShare(shelf.id, share)} className="text-xs flex items-center gap-1 text-red-500 hover:bg-red-50 px-2 py-1 rounded-md font-bold transition-colors"><UserX size={14}/> Stop Delen</button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {impShelves.length > 0 && (
                                        <>
                                            <h3 className="text-lg font-black text-purple-800 mt-8 mb-4 pl-2">Schappen van {impersonatedUser.name}</h3>
                                            <div className="space-y-4">
                                                {[...impShelves].sort((a,b) => (a.order||0)-(b.order||0)).map((shelf, index) => (
                                                    <div key={shelf.id} className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 pl-6 bg-purple-50 rounded-2xl border border-purple-200 gap-4 transition-all hover:bg-purple-100 relative overflow-hidden">
                                                        <div className={`absolute top-0 left-0 w-3 h-full ${shelf.color || 'bg-purple-500'}`}></div>
                                                        <div className="flex items-center gap-4">
                                                            <div>
                                                                <p className="font-bold text-lg text-purple-900">{shelf.name}</p>
                                                                {shelf.description && <p className="text-xs text-purple-600 truncate max-w-xs">{shelf.description}</p>}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                                            
                                                            {userData && userData.role === 'admin' && (
                                                                <button onClick={() => setAdminPushData({ isOpen: true, type: 'shelf', item: shelf, targetUid: '', targetShelfId: '', includeBooks: true })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-purple-100 border border-purple-300 text-purple-800 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-purple-200">
                                                                    <SendToBack size={16}/> Push
                                                                </button>
                                                            )}

                                                            <button onClick={() => setEditShelfData({ isOpen: true, id: shelf.id, name: shelf.name, description: shelf.description || '', color: shelf.color || 'bg-amber-500', tags: shelf.tags || '', _ownerUid: shelf._ownerUid })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white border border-purple-200 text-purple-700 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-purple-50"><Edit3 size={16}/> Bewerk</button>
                                                            <button onClick={() => handleDeleteShelf(shelf.id, shelf.name, shelf._ownerUid)} className="p-2 text-red-500 hover:bg-red-50 rounded-xl"><Trash2 size={20}/></button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                                
                                <div className="mt-12 mb-6">
                                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
                                        <div>
                                            <h2 className="text-2xl font-black text-stone-800">Beheer Bibliotheken</h2>
                                            <p className="text-stone-500 font-medium">Uitleenlocaties met eigen label-kleuren.</p>
                                        </div>
                                        <button onClick={() => setIsLibraryModalOpen(true)} className="flex items-center gap-2 bg-blue-500 text-white px-5 py-3 rounded-xl font-bold shadow-lg w-full sm:w-auto justify-center"><Plus size={20} /> Nieuwe Bieb</button>
                                    </div>
                                </div>
                                <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-md border border-stone-200/60">
                                    <h3 className="text-lg font-black text-stone-800 mb-4 pl-2">Mijn Bibliotheken</h3>
                                    {myLibraries.length === 0 ? (
                                        <p className="text-stone-400 text-sm pl-2">Je hebt nog geen bibliotheken toegevoegd.</p>
                                    ) : (
                                        <div className="space-y-4">
                                            {myLibraries.map((lib) => (
                                                <div key={lib.id} className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 pl-6 bg-stone-50 rounded-2xl border border-stone-200 gap-4 transition-all hover:bg-stone-100 relative overflow-hidden">
                                                    <div className={`absolute top-0 left-0 w-3 h-full ${lib.color || 'bg-blue-500'}`}></div>
                                                    <div>
                                                        <p className="font-bold text-lg text-stone-800">{lib.name}</p>
                                                    </div>
                                                    <div className="flex items-center gap-2 w-full sm:w-auto">
                                                        {userData && userData.role === 'admin' && (
                                                            <button onClick={() => setAdminPushData({ isOpen: true, type: 'library', item: lib, targetUid: '', targetShelfId: '', includeBooks: true })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-blue-100 border border-blue-200 text-blue-800 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-blue-200">
                                                                <SendToBack size={16}/> Push
                                                            </button>
                                                        )}

                                                        <button onClick={() => setEditLibraryData({ isOpen: true, id: lib.id, name: lib.name, color: lib.color || 'bg-blue-500', _ownerUid: lib._ownerUid })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white border border-stone-200 text-stone-700 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-stone-100"><Edit3 size={16}/> Bewerk</button>
                                                        <button onClick={() => handleDeleteLibrary(lib.id, lib.name, lib._ownerUid)} className="p-2 text-red-500 hover:bg-red-50 rounded-xl"><Trash2 size={20}/></button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {impLibraries.length > 0 && (
                                        <>
                                            <h3 className="text-lg font-black text-purple-800 mt-8 mb-4 pl-2">Bibliotheken van {impersonatedUser.name}</h3>
                                            <div className="space-y-4">
                                                {impLibraries.map((lib) => (
                                                    <div key={lib.id} className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 pl-6 bg-purple-50 rounded-2xl border border-purple-200 gap-4 transition-all hover:bg-purple-100 relative overflow-hidden">
                                                        <div className={`absolute top-0 left-0 w-3 h-full ${lib.color || 'bg-purple-500'}`}></div>
                                                        <div>
                                                            <p className="font-bold text-lg text-purple-900">{lib.name}</p>
                                                        </div>
                                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                                            
                                                            {userData && userData.role === 'admin' && (
                                                                <button onClick={() => setAdminPushData({ isOpen: true, type: 'library', item: lib, targetUid: '', targetShelfId: '', includeBooks: true })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-purple-100 border border-purple-300 text-purple-800 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-purple-200">
                                                                    <SendToBack size={16}/> Push
                                                                </button>
                                                            )}

                                                            <button onClick={() => setEditLibraryData({ isOpen: true, id: lib.id, name: lib.name, color: lib.color || 'bg-blue-500', _ownerUid: lib._ownerUid })} className="flex-1 sm:flex-none flex items-center justify-center gap-1 bg-white border border-purple-200 text-purple-700 px-3 py-2 rounded-xl text-sm font-bold shadow-sm hover:bg-purple-50"><Edit3 size={16}/> Bewerk</button>
                                                            <button onClick={() => handleDeleteLibrary(lib.id, lib.name, lib._ownerUid)} className="p-2 text-red-500 hover:bg-red-50 rounded-xl"><Trash2 size={20}/></button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {activeTab === 'statistieken' && (() => {
                            const ownBooks = myBooks.filter(b => b.shelfId !== 'wishlist');
                            const lastLogByBook = myLogs.reduce((acc, l) => { if (!acc[l.bookId] || l.date > acc[l.bookId]) acc[l.bookId] = l.date; return acc; }, {});
                            const finishedDate = (b) => b.finishedAt ? new Date(b.finishedAt) : (lastLogByBook[b.id] ? new Date(lastLogByBook[b.id] + 'T12:00:00') : (b.addedAt ? new Date(b.addedAt) : null));
                            const finished = ownBooks.filter(isBookFinished).map(b => ({ ...b, _fd: finishedDate(b) }))
                                .concat(ownBooks.flatMap(b => (b.reads || []).filter(r => r.finishedAt).map(r => ({ ...b, _fd: new Date(r.finishedAt), rating: r.rating || 0 }))))
                                .filter(b => b._fd);
                            const stoppedYear = ownBooks.filter(b => isStopped(b) && b.stoppedAt && new Date(b.stoppedAt).getFullYear() === statsYear).length;
                            const now0 = new Date();
                            const finishedYear = finished.filter(b => b._fd.getFullYear() === statsYear);
                            const pagesYear = finishedYear.filter(b => b.format !== 'audio').reduce((sum, b) => sum + (parseInt(b.totalPages) || 0), 0);
                            const audioMinYear = finishedYear.filter(b => b.format === 'audio').reduce((sum, b) => sum + (parseInt(b.totalPages) || 0), 0);
                            const allDates = Object.keys(myLogsByDate).sort();
                            const readingDaysYear = allDates.filter(d => d.startsWith(`${statsYear}-`)).length;
                            const minutesYear = myLogs.filter(l => (l.date || '').startsWith(`${statsYear}-`)).reduce((n, l) => n + (l.minutes || 0), 0);
                            const monthPrefix = `${now0.getFullYear()}-${String(now0.getMonth() + 1).padStart(2, '0')}-`;
                            const minutesMonth = myLogs.filter(l => (l.date || '').startsWith(monthPrefix)).reduce((n, l) => n + (l.minutes || 0), 0);
                            let longest = 0, run = 0, prev = null;
                            allDates.forEach(d => {
                                const cur = new Date(d + 'T12:00:00');
                                run = (prev && Math.round((cur - prev) / 86400000) === 1) ? run + 1 : 1;
                                longest = Math.max(longest, run); prev = cur;
                            });
                            const perMonth = Array.from({ length: 12 }, (_, m) => finishedYear.filter(b => b._fd.getMonth() === m).length);
                            const maxMonth = Math.max(1, ...perMonth);
                            const rated = finishedYear.filter(b => b.rating > 0);
                            const avgRating = rated.length ? (rated.reduce((s2, b) => s2 + b.rating, 0) / rated.length) : 0;
                            const goal = (myStats.readingGoals || {})[statsYear] || 0;
                            const goalPct = goal > 0 ? Math.min(100, Math.round((finishedYear.length / goal) * 100)) : 0;
                            const now = new Date();
                            const isCurrentYear = statsYear === now.getFullYear();
                            const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 1)) / 86400000) + 1;
                            const expectedByNow = goal > 0 && isCurrentYear ? Math.round(goal * dayOfYear / 365) : 0;
                            const reading = ownBooks.filter(b => !isBookFinished(b) && !isStopped(b) && (parseInt(b.pagesRead) || 0) > 0);
                            const pacePerDay = (() => { const recent = myLogs.filter(l => typeof l.pages === 'number'); if (recent.length < 2) return null; const byBook = {}; recent.forEach(l => (byBook[l.bookId] ||= []).push(l)); let pages = 0, days = new Set(); Object.values(byBook).forEach(list => { list.sort((a, b) => a.date.localeCompare(b.date)); for (let i = 1; i < list.length; i++) { const d = list[i].pages - list[i - 1].pages; if (d > 0) pages += d; } }); recent.forEach(l => days.add(l.date)); return days.size > 1 && pages > 0 ? Math.round(pages / days.size) : null; })();
                            const countBy = (arr, keyFn) => Object.entries(arr.reduce((acc, b) => { keyFn(b).forEach(k => { if (k) acc[k] = (acc[k] || 0) + 1; }); return acc; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
                            const topAuthors = countBy(ownBooks, b => [b.author && !/^onbekend/i.test(b.author) ? b.author : null]);
                            const topTags = countBy(ownBooks, b => (b.tags || '').split(',').map(t => t.trim()).filter(Boolean));
                            const formats = { fysiek: 0, ebook: 0, audio: 0 };
                            ownBooks.forEach(b => { formats[b.format || 'fysiek'] = (formats[b.format || 'fysiek'] || 0) + 1; });
                            const years = Array.from(new Set([now.getFullYear(), ...finished.map(b => b._fd.getFullYear()), ...allDates.map(d => parseInt(d))])).filter(Boolean).sort((a, b) => b - a);

                            const StatCard = ({ icon, label, value, sub }) => (
                                <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60">
                                    <div className="flex items-center gap-2 text-stone-500 text-xs font-bold uppercase tracking-wider mb-2">{icon} {label}</div>
                                    <p className="text-3xl sm:text-4xl font-bold text-stone-800 leading-none">{value}</p>
                                    {sub && <p className="text-xs text-stone-500 font-medium mt-2">{sub}</p>}
                                </div>
                            );

                            return (
                                <div className="max-w-5xl mx-auto space-y-6">
                                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                        <h2 className="text-3xl font-black flex items-center gap-3 text-stone-800"><BarChart3 className="text-amber-500" size={32}/> Statistieken</h2>
                                        <div className="flex gap-2 w-full sm:w-auto">
                                            <select value={statsYear} onChange={e => setStatsYear(parseInt(e.target.value))} className="bg-white border-2 border-stone-200 rounded-xl px-4 py-2 font-bold text-stone-700 outline-none focus:border-amber-400">
                                                {years.map(y => <option key={y} value={y}>{y}</option>)}
                                            </select>
                                            <button disabled={isSharingYear || finishedYear.length === 0} onClick={() => {
                                                const yearAuthors = countBy(finishedYear, b => [b.author && !/^onbekend/i.test(b.author) ? b.author : null]);
                                                handleShareYear({ year: statsYear, name: userData.name, finished: [...finishedYear].sort((a, b) => a._fd - b._fd), pages: pagesYear, days: readingDaysYear, longest, topAuthor: yearAuthors[0] && yearAuthors[0][1] > 1 ? yearAuthors[0][0] : '', avgRating });
                                            }} className="flex-1 sm:flex-none bg-stone-800 hover:bg-stone-900 text-white px-4 py-2 rounded-xl font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                                                {isSharingYear ? <Loader2 size={16} className="animate-spin"/> : <Share2 size={16}/>} Deel jaaroverzicht
                                            </button>
                                        </div>
                                    </div>

                                    {/* LEESDOEL */}
                                    <div className="brand-tile rounded-3xl p-5 sm:p-6 shadow-lg text-white relative overflow-hidden">
                                        <div className="flex flex-col sm:flex-row justify-between gap-4">
                                            <div className="flex-1">
                                                <p className="text-xs font-bold uppercase tracking-wider text-white/80 flex items-center gap-1"><Target size={14}/> Leesdoel {statsYear}</p>
                                                <p className="text-4xl sm:text-5xl font-bold mt-1">{finishedYear.length}{goal > 0 && <span className="text-2xl text-white/80"> / {goal} boeken</span>}</p>
                                                {goal > 0 ? (
                                                    <>
                                                        <div className="w-full bg-black/20 rounded-full h-3 mt-4 overflow-hidden"><div className="h-full rounded-full transition-all" style={{ width: `${goalPct}%`, backgroundColor: '#FFFFFF' }}></div></div>
                                                        <p className="text-sm font-bold mt-2 text-white/90">
                                                            {finishedYear.length >= goal ? 'Doel gehaald! 🎉' : isCurrentYear ? (finishedYear.length >= expectedByNow ? `Je ligt op schema (${goalPct}%).` : `Je loopt ${expectedByNow - finishedYear.length} boek(en) achter op schema.`) : `${goalPct}% van je doel.`}
                                                        </p>
                                                    </>
                                                ) : <p className="text-sm font-medium mt-2 text-white/90">Stel een doel in om je voortgang te volgen.</p>}
                                            </div>
                                            <form onSubmit={handleSaveReadingGoal} className="flex sm:flex-col gap-2 sm:w-40">
                                                <input type="number" min="0" value={goalInput} onChange={e => setGoalInput(e.target.value)} placeholder={goal ? String(goal) : 'Aantal'} className="flex-1 sm:flex-none w-full rounded-xl px-3 py-2 text-stone-800 font-bold outline-none" />
                                                <button type="submit" disabled={!goalInput} className="bg-stone-900 text-white px-4 py-2 rounded-xl font-bold text-sm disabled:opacity-60">{goal ? 'Wijzig doel' : 'Stel in'}</button>
                                            </form>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                                        <StatCard icon={<BookOpen size={14}/>} label="Uitgelezen" value={finishedYear.length} sub={`${finished.length} in totaal${stoppedYear ? `, ${stoppedYear} gestopt` : ''}`} />
                                        <StatCard icon={<Clock size={14}/>} label="Leestijd" value={minutesYear ? formatMinutes(minutesYear) : '–'} sub={minutesMonth ? `${formatMinutes(minutesMonth)} deze maand` : 'via de leessessie-timer'} />
                                        <StatCard icon={<FileText size={14}/>} label="Pagina's" value={pagesYear.toLocaleString('nl-BE')} sub={audioMinYear > 0 ? `+ ${Math.round(audioMinYear / 60)} uur luisteren` : `in ${statsYear}`} />
                                        <StatCard icon={<Flame size={14}/>} label="Leesdagen" value={readingDaysYear} sub={`Langste streak: ${longest} dagen${pacePerDay ? `, ±${pacePerDay} p. per leesdag` : ''}`} />
                                        <StatCard icon={<Star size={14}/>} label="Gem. score" value={avgRating ? avgRating.toFixed(1) : '–'} sub={rated.length ? `${rated.length} beoordeeld` : 'nog geen scores'} />
                                    </div>

                                    {/* PER MAAND */}
                                    <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-sm border border-stone-200/60">
                                        <h3 className="text-lg font-black text-stone-800 mb-4">Uitgelezen per maand</h3>
                                        <div className="flex items-end gap-1 sm:gap-2 h-40">
                                            {perMonth.map((count, m) => (
                                                <div key={m} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                                                    {count > 0 && <span className="text-[10px] sm:text-xs font-bold text-stone-600">{count}</span>}
                                                    <div className={`w-full rounded-t-md ${count > 0 ? 'bg-amber-500' : 'bg-stone-100'}`} style={{ height: count > 0 ? `${(count / maxMonth) * 100}%` : '4px' }} title={`${monthNames[m]}: ${count}`}></div>
                                                    <span className="text-[9px] sm:text-[11px] font-bold text-stone-400">{monthNames[m].slice(0, 3)}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60">
                                            <h3 className="text-lg font-black text-stone-800 mb-3 flex items-center gap-2"><Trophy size={18} className="text-amber-500"/> Top auteurs</h3>
                                            {topAuthors.length === 0 ? <p className="text-sm text-stone-400">Nog geen gegevens.</p> : topAuthors.map(([name, count], i) => (
                                                <div key={name} className="flex justify-between items-center py-1.5 border-b border-stone-100 last:border-0 text-sm"><span className="font-bold text-stone-700 truncate pr-2">{i + 1}. {name}</span><span className="text-stone-500 font-bold flex-shrink-0">{count}</span></div>
                                            ))}
                                        </div>
                                        <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60">
                                            <h3 className="text-lg font-black text-stone-800 mb-3 flex items-center gap-2"><Tag size={18} className="text-amber-500"/> Top genres</h3>
                                            {topTags.length === 0 ? <p className="text-sm text-stone-400">Voeg tags toe aan je boeken.</p> : topTags.map(([name, count]) => (
                                                <div key={name} className="flex justify-between items-center py-1.5 border-b border-stone-100 last:border-0 text-sm"><span className="font-bold text-stone-700 truncate pr-2">{name}</span><span className="text-stone-500 font-bold flex-shrink-0">{count}</span></div>
                                            ))}
                                        </div>
                                        <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60">
                                            <h3 className="text-lg font-black text-stone-800 mb-3">Formaat</h3>
                                            {[['fysiek', 'Fysiek', Book, 'bg-amber-500'], ['ebook', 'E-book', Tablet, 'bg-blue-500'], ['audio', 'Audioboek', Headphones, 'bg-purple-500']].map(([key, label, Icon, color]) => {
                                                const pct = ownBooks.length ? Math.round((formats[key] / ownBooks.length) * 100) : 0;
                                                return (
                                                    <div key={key} className="mb-3 last:mb-0">
                                                        <div className="flex justify-between text-sm font-bold text-stone-700 mb-1"><span className="flex items-center gap-1"><Icon size={14}/> {label}</span><span>{formats[key]}</span></div>
                                                        <div className="w-full bg-stone-100 rounded-full h-2"><div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }}></div></div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {reading.length > 0 && (
                                        <div className="bg-white rounded-3xl p-5 shadow-sm border border-stone-200/60">
                                            <h3 className="text-lg font-black text-stone-800 mb-4">Nu aan het lezen ({reading.length})</h3>
                                            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                                                <BookList books={reading} onSelect={(b) => { setSelectedBook(b); setBookModalTab('overzicht'); }} allLibraries={allLibraries} />
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })()}

                        {activeTab === 'aanraders' && (() => {
                            const ownedTitles = new Set(books.map(b => normTitle(b.title)));
                            const ownedIsbns = new Set(books.map(b => normalizeIsbn(b.isbn)).filter(Boolean));
                            const seen = new Set();
                            const groups = recs.groups.map(g => ({ ...g, items: g.items.filter(it => {
                                const t = normTitle(it.title);
                                if (!t || ownedTitles.has(t) || (it.isbn && ownedIsbns.has(it.isbn)) || seen.has(t)) return false;
                                seen.add(t); return true;
                            }).slice(0, 10) })).filter(g => g.items.length);
                            return (
                                <div className="max-w-6xl mx-auto space-y-8">
                                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                                        <div>
                                            <h2 className="text-3xl sm:text-4xl font-extrabold text-stone-800">Aanraders</h2>
                                            <p className="text-stone-500 mt-1">Op basis van de auteurs en genres die je het meest leest en het hoogst beoordeelt.</p>
                                        </div>
                                        <button onClick={() => loadRecommendations(true)} disabled={recs.loading} className="self-start sm:self-auto bg-white border border-stone-200 hover:border-stone-400 text-stone-700 px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-2 disabled:opacity-50"><RefreshCw size={15} className={recs.loading ? 'animate-spin' : ''}/> Vernieuwen</button>
                                    </div>
                                    {recs.error && <p className="text-sm font-bold text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">{recs.error}</p>}
                                    {recs.loading && !groups.length ? (
                                        <div className="py-16 flex justify-center gap-2 text-stone-500 font-bold"><Loader2 className="animate-spin text-amber-500"/> Aanraders zoeken...</div>
                                    ) : !groups.length && !recs.error ? (
                                        <div className="bg-white border border-stone-200 rounded-3xl p-8 text-center">
                                            <ThumbsUp size={36} className="text-stone-300 mx-auto mb-3"/>
                                            <p className="font-bold text-stone-700">Nog te weinig om op te baseren</p>
                                            <p className="text-sm text-stone-500 mt-1">Voeg wat boeken toe (met auteur en tags) en beoordeel wat je uitlas.</p>
                                        </div>
                                    ) : groups.map(g => (
                                        <section key={g.query}>
                                            <h3 className="text-xl font-extrabold text-stone-800 mb-3">{g.label}</h3>
                                            <div className="flex gap-4 overflow-x-auto hide-scrollbar pb-2 -mx-4 px-4 md:mx-0 md:px-0">
                                                {g.items.map(it => (
                                                    <div key={it.key} className="flex-shrink-0 w-32 sm:w-36">
                                                        <div className="aspect-[2/3] book-cover relative overflow-hidden bg-stone-200 mb-2">
                                                            <div className="absolute inset-0 flex items-center justify-center p-2 text-center text-[10px] font-bold text-stone-500">{it.title}</div>
                                                            {it.cover ? <img src={it.cover} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" onError={e => { e.currentTarget.style.display = 'none'; }} /> : null}
                                                        </div>
                                                        <p className="text-sm font-bold text-stone-800 leading-tight line-clamp-2">{it.title}</p>
                                                        <p className="text-xs text-stone-500 truncate">{it.author}</p>
                                                        <div className="flex gap-1.5 mt-2">
                                                            <button onClick={async () => { try { await addToWishlist(it); showToast(`"${it.title}" staat op je wensenlijst.`); setRecs(r => ({ ...r })); } catch (e) { showToast('Toevoegen mislukt.', 'error'); } }} className="flex-1 bg-amber-500 hover:bg-amber-600 text-white rounded-lg py-1.5 text-xs font-bold flex items-center justify-center gap-1"><Star size={12}/> Wil ik</button>
                                                            <a href={findBookUrl(it, 'bibliotheek.be')} target="_blank" rel="noopener noreferrer" className="bg-stone-100 border border-stone-200 text-stone-700 rounded-lg px-2 py-1.5" title="Zoek in de bib" aria-label={`Zoek ${it.title} in de bib`}><Library size={13}/></a>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            );
                        })()}

                        {activeTab === 'reeksen' && (() => {
                            const groups = {};
                            books.forEach(b => {
                                if (!b.seriesName || !b.seriesName.trim()) return;
                                const key = b.seriesName.trim().toLowerCase();
                                (groups[key] ||= { name: b.seriesName.trim(), books: [] }).books.push(b);
                            });
                            const series = Object.values(groups).map(g => {
                                const numbered = g.books.filter(b => !isNaN(parseFloat(b.seriesNumber)));
                                const max = numbered.length ? Math.max(...numbered.map(b => Math.floor(parseFloat(b.seriesNumber)))) : 0;
                                const slots = [];
                                for (let n = 1; n <= max; n++) {
                                    const here = numbered.filter(b => Math.floor(parseFloat(b.seriesNumber)) === n);
                                    if (here.length) here.forEach(b => slots.push({ n, book: b })); else slots.push({ n, book: null });
                                }
                                g.books.filter(b => isNaN(parseFloat(b.seriesNumber))).forEach(b => slots.push({ n: null, book: b }));
                                const read = g.books.filter(isFinishedBook).length;
                                const missing = slots.filter(x => !x.book).map(x => x.n);
                                const next = slots.find(x => x.book && !isFinishedBook(x.book) && !isStopped(x.book));
                                return { ...g, slots, read, missing, next, total: Math.max(max, g.books.length) };
                            }).sort((a, b) => (b.next ? 1 : 0) - (a.next ? 1 : 0) || a.name.localeCompare(b.name));
                            const statusOf = (b) => isFinishedBook(b) ? { label: 'Gelezen', cls: 'bg-green-500' } : isStopped(b) ? { label: 'Gestopt', cls: 'bg-stone-500' } : b.shelfId === 'wishlist' ? { label: 'Wensenlijst', cls: 'bg-amber-500' } : (parseInt(b.pagesRead) || 0) > 0 ? { label: `${Math.round((b.pagesRead / (b.totalPages || 1)) * 100)}%`, cls: 'bg-blue-500' } : { label: 'Ongelezen', cls: 'bg-stone-400' };
                            return (
                                <div className="max-w-6xl mx-auto space-y-6">
                                    <div>
                                        <h2 className="text-3xl sm:text-4xl font-extrabold text-stone-800">Reeksen</h2>
                                        <p className="text-stone-500 mt-1">Welke delen je hebt, gelezen hebt of nog mist.</p>
                                    </div>
                                    {series.length === 0 ? (
                                        <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center">
                                            <Layers size={40} className="text-stone-300 mx-auto mb-3"/>
                                            <p className="font-bold text-stone-700">Nog geen reeksen</p>
                                            <p className="text-sm text-stone-500 mt-1">Vul bij een boek "Reeks / Serie" en het deelnummer in, dan verschijnt de reeks hier.</p>
                                        </div>
                                    ) : series.map(g => (
                                        <section key={g.name} className="bg-white rounded-3xl border border-stone-200 p-5">
                                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-4">
                                                <div>
                                                    <h3 className="text-xl font-extrabold text-stone-800">{g.name}</h3>
                                                    <p className="text-sm text-stone-500">{g.read} van {g.total} gelezen{g.missing.length ? `, deel ${g.missing.join(', ')} ontbreekt` : ''}</p>
                                                </div>
                                                {g.next && <button onClick={() => openBook(g.next.book)} className="text-sm font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1 self-start sm:self-auto"><Play size={13} fill="currentColor"/> Volgende: {g.next.n ? `deel ${g.next.n}` : g.next.book.title}</button>}
                                            </div>
                                            <div className="w-full bg-stone-200 rounded-full h-1.5 mb-4"><div className="h-full bg-amber-500 rounded-full" style={{ width: `${Math.round((g.read / Math.max(1, g.total)) * 100)}%` }}></div></div>
                                            <div className="flex gap-3 overflow-x-auto hide-scrollbar pb-1">
                                                {g.slots.map((slot, i) => slot.book ? (
                                                    <button key={slot.book.id} onClick={() => openBook(slot.book)} className="group flex-shrink-0 w-24 text-left">
                                                        <div className="aspect-[2/3] book-cover relative overflow-hidden bg-stone-200 mb-1.5">
                                                            {slot.book.cover ? <img src={slot.book.cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <div className="absolute inset-0 flex items-center justify-center p-2 text-center text-[9px] font-bold text-stone-500">{slot.book.title}</div>}
                                                            <span className={`absolute bottom-1 left-1 right-1 text-center text-white text-[9px] font-bold rounded px-1 py-0.5 z-10 ${statusOf(slot.book).cls}`}>{statusOf(slot.book).label}</span>
                                                        </div>
                                                        <p className="text-[11px] font-bold text-stone-500">{slot.n ? `Deel ${slot.book.seriesNumber}` : 'Zonder nummer'}</p>
                                                        <p className="text-xs font-bold text-stone-800 line-clamp-2 leading-tight">{slot.book.title}</p>
                                                    </button>
                                                ) : (
                                                    <div key={`missing-${slot.n}-${i}`} className="flex-shrink-0 w-24">
                                                        <div className="aspect-[2/3] rounded-lg border-2 border-dashed border-stone-300 flex flex-col items-center justify-center text-center p-2 mb-1.5">
                                                            <span className="text-2xl font-extrabold text-stone-300">{slot.n}</span>
                                                            <span className="text-[10px] font-bold text-stone-400">ontbreekt</span>
                                                        </div>
                                                        <p className="text-[11px] font-bold text-stone-400">Deel {slot.n}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        </section>
                                    ))}
                                </div>
                            );
                        })()}

                        {activeTab === 'leesclubs' && (() => {
                            const club = clubs.find(c => c.id === activeClubId);
                            if (!club) return (
                                <div className="max-w-3xl mx-auto space-y-6">
                                    <div>
                                        <h2 className="text-3xl sm:text-4xl font-extrabold text-stone-800">Leesclubs</h2>
                                        <p className="text-stone-500 mt-1">Lees samen met vrienden hetzelfde boek, zie elkaars voortgang en praat erover zonder spoilers.</p>
                                    </div>
                                    {clubs.length === 0 ? (
                                        <div className="bg-white border border-stone-200 rounded-3xl p-8 text-center">
                                            <MessageCircle size={36} className="text-stone-300 mx-auto mb-3"/>
                                            <p className="font-bold text-stone-700">Nog geen leesclubs</p>
                                            <p className="text-sm text-stone-500 mt-1">Open een boek dat je (wilt) lezen en kies "Samen lezen met vrienden".</p>
                                        </div>
                                    ) : clubs.map(c => {
                                        const unread = clubMessages.filter(m => m.clubId === c.id && m.uid !== user.uid).length;
                                        return (
                                            <button key={c.id} onClick={() => setActiveClubId(c.id)} className="w-full bg-white border border-stone-200 hover:border-amber-400 rounded-3xl p-4 flex gap-4 items-center text-left">
                                                <div className="w-14 aspect-[2/3] book-cover relative overflow-hidden bg-stone-200 flex-shrink-0">{c.cover && <img src={c.cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}</div>
                                                <div className="flex-1 min-w-0">
                                                    <p className="font-extrabold text-stone-800 truncate">{c.title}</p>
                                                    <p className="text-sm text-stone-500 truncate">{(c.members || []).map(uid => (c.memberNames || {})[uid]).filter(Boolean).join(', ')}</p>
                                                </div>
                                                {unread > 0 && <span className="text-xs font-bold text-stone-500 flex items-center gap-1"><MessageCircle size={13}/> {unread}</span>}
                                                <ChevronRight size={18} className="text-stone-400"/>
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                            const myPages = myClubPages(club);
                            const linked = club.bookIds && club.bookIds[user.uid];
                            const myCopy = !linked ? books.find(b => !b._ownerUid && ((club.isbn && normalizeIsbn(b.isbn) === club.isbn) || normTitle(b.title) === normTitle(club.title))) : null;
                            const total = club.totalPages || 0;
                            const msgs = clubMessages.filter(m => m.clubId === club.id);
                            const people = (club.members || []).map(uid => ({ uid, name: (club.memberNames || {})[uid] || 'Lezer', p: (club.progress || {})[uid] })).sort((a, b) => ((b.p?.pages) || 0) - ((a.p?.pages) || 0));
                            return (
                                <div className="max-w-3xl mx-auto space-y-5">
                                    <button onClick={() => setActiveClubId(null)} className="text-sm font-bold text-stone-500 hover:text-stone-800 flex items-center gap-1"><ChevronLeft size={16}/> Alle leesclubs</button>
                                    <section className="bg-white border border-stone-200 rounded-3xl p-5 flex gap-4">
                                        <div className="w-20 aspect-[2/3] book-cover relative overflow-hidden bg-stone-200 flex-shrink-0">{club.cover && <img src={club.cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}</div>
                                        <div className="flex-1 min-w-0">
                                            <h2 className="text-2xl font-extrabold text-stone-800 leading-tight">{club.title}</h2>
                                            <p className="text-stone-500">{club.author}</p>
                                            <div className="flex flex-wrap gap-2 mt-3">
                                                <button onClick={() => { setClubInvite({ clubId: club.id }); setInviteSelection([]); }} className="text-xs font-bold bg-amber-500 text-white px-3 py-1.5 rounded-lg flex items-center gap-1"><UserPlus size={13}/> Uitnodigen</button>
                                                <button onClick={() => handleLeaveClub(club)} className="text-xs font-bold bg-stone-100 border border-stone-200 text-stone-600 px-3 py-1.5 rounded-lg">Verlaten</button>
                                            </div>
                                        </div>
                                    </section>

                                    {!linked && (
                                        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                                            <p className="font-bold text-amber-900">Koppel je eigen exemplaar</p>
                                            <p className="text-sm text-amber-800 mb-3">Dan wordt je voortgang automatisch gedeeld en zie je berichten tot waar jij bent.</p>
                                            {myCopy ? (
                                                <button onClick={() => handleLinkClubBook(club, myCopy)} className="text-sm font-bold bg-amber-500 text-white px-4 py-2 rounded-xl">Koppel "{myCopy.title}" uit mijn kast</button>
                                            ) : (
                                                <button onClick={() => handleJoinWithWishlist(club)} className="text-sm font-bold bg-amber-500 text-white px-4 py-2 rounded-xl">Zet op mijn wensenlijst en lees mee</button>
                                            )}
                                        </section>
                                    )}

                                    <section className="bg-white border border-stone-200 rounded-3xl p-5">
                                        <h3 className="font-extrabold text-stone-800 mb-3">Voortgang</h3>
                                        <div className="space-y-3">
                                            {people.map(pp => {
                                                const t = (pp.p && pp.p.total) || total;
                                                const pct = t > 0 && pp.p ? Math.min(100, Math.round((pp.p.pages / t) * 100)) : 0;
                                                return (
                                                    <div key={pp.uid}>
                                                        <div className="flex justify-between text-sm mb-1"><span className="font-bold text-stone-800">{pp.name}{pp.uid === user.uid ? ' (jij)' : ''}</span><span className="text-stone-500 font-semibold">{pp.p ? `p. ${pp.p.pages}${t ? ` / ${t}` : ''}` : 'nog niet begonnen'}</span></div>
                                                        <div className="w-full bg-stone-200 rounded-full h-2"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-green-500' : 'bg-amber-500'}`} style={{ width: `${pct}%` }}></div></div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>

                                    <section className="bg-white border border-stone-200 rounded-3xl p-5">
                                        <h3 className="font-extrabold text-stone-800 mb-1">Gesprek</h3>
                                        <p className="text-xs text-stone-500 mb-4">Berichten van verder in het boek dan jij (p. {myPages}) blijven verborgen tot je erop tikt.</p>
                                        <div className="space-y-3 max-h-[50vh] overflow-y-auto">
                                            {msgs.length === 0 && <p className="text-sm text-stone-400">Nog geen berichten. Trap het gesprek af!</p>}
                                            {msgs.map(m => {
                                                const mine = m.uid === user.uid;
                                                const spoiler = !mine && (m.page || 0) > myPages && !revealed[m.id];
                                                return (
                                                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                                                        <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${mine ? 'bg-amber-500 text-white' : 'bg-stone-100 text-stone-800'}`}>
                                                            <p className={`text-[11px] font-bold mb-0.5 ${mine ? 'text-white/80' : 'text-stone-500'}`}>{mine ? 'Jij' : m.name} · p. {m.page || 0}</p>
                                                            {spoiler ? (
                                                                <button onClick={() => setRevealed(r => ({ ...r, [m.id]: true }))} className="text-sm italic text-stone-500 underline decoration-dotted">Mogelijke spoiler (vanaf p. {m.page}). Tik om te tonen.</button>
                                                            ) : <p className="text-sm whitespace-pre-wrap">{m.text}</p>}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <form onSubmit={(e) => handleSendClubMessage(e, club)} className="flex gap-2 mt-4">
                                            <input value={clubDraft} onChange={e => setClubDraft(e.target.value)} placeholder={`Schrijf iets (je bent op p. ${myPages})...`} className="flex-1 border border-stone-200 rounded-xl px-3 py-2 bg-stone-50 outline-none text-sm" />
                                            <button type="submit" disabled={!clubDraft.trim()} className="bg-amber-500 text-white px-3 rounded-xl disabled:opacity-40" aria-label="Versturen"><Send size={16}/></button>
                                        </form>
                                    </section>
                                </div>
                            );
                        })()}

                        {activeTab === 'vrienden' && (() => {
                            const following = userData.following || [];
                            const friends = displayCommunityUsers.filter(u => following.includes(u.uid));
                            const others = displayCommunityUsers.filter(u => !following.includes(u.uid));
                            const EMOJIS = ['👏', '❤️', '😮', '📚'];
                            return (
                                <div className="max-w-3xl mx-auto space-y-6">
                                    <div>
                                        <h2 className="text-3xl sm:text-4xl font-extrabold text-stone-800">Vrienden</h2>
                                        <p className="text-stone-500 mt-1">Wat de lezers die je volgt nu lezen en uitlazen.</p>
                                    </div>

                                    {reactionsToMe.length > 0 && (
                                        <section className="bg-white border border-stone-200 rounded-3xl p-5">
                                            <h3 className="font-extrabold text-stone-800 mb-3 flex items-center gap-2"><MessageCircle size={18} className="text-amber-500"/> Reacties op jouw boeken</h3>
                                            <div className="space-y-2">
                                                {reactionsToMe.slice(0, 6).map(r => {
                                                    const b = myBooks.find(x => x.id === r.bookId);
                                                    return (
                                                        <button key={r.id} onClick={() => b && openBook(b)} className="w-full text-left text-sm text-stone-700 flex gap-2 items-baseline hover:text-stone-900">
                                                            <span className="font-bold flex-shrink-0">{r.fromName}</span>
                                                            <span className="truncate">{r.text ? `${r.emoji ? r.emoji + ' ' : ''}${r.text}` : r.emoji} <span className="text-stone-400">bij {r.bookTitle}</span></span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </section>
                                    )}

                                    {friends.length === 0 ? (
                                        <div className="bg-white border border-stone-200 rounded-3xl p-6 text-center">
                                            <Heart size={36} className="text-stone-300 mx-auto mb-3"/>
                                            <p className="font-bold text-stone-700">Je volgt nog niemand</p>
                                            <p className="text-sm text-stone-500 mt-1">{others.length ? 'Volg hieronder een lezer om te zien wat die leest.' : 'Vrienden verschijnen hier zodra ze jouw e-mailadres toevoegen in hun privacy-instellingen (Beheer).'}</p>
                                        </div>
                                    ) : friendFeed.loading ? (
                                        <div className="py-10 flex justify-center text-stone-500 font-bold gap-2"><Loader2 className="animate-spin text-amber-500"/> Laden...</div>
                                    ) : friendFeed.items.length === 0 ? (
                                        <div className="bg-white border border-stone-200 rounded-3xl p-6 text-center text-stone-500 text-sm">De mensen die je volgt, lezen op dit moment niets en lazen de laatste maanden niets uit.</div>
                                    ) : (
                                        <div className="space-y-4">
                                            {friendFeed.items.map(item => {
                                                const pct = item.book.totalPages > 0 ? Math.min(100, Math.round((item.book.pagesRead / item.book.totalPages) * 100)) : 0;
                                                const itemReactions = reactions.filter(r => r.bookId === item.book.id && r.toUid === item.friend.uid);
                                                return (
                                                    <article key={item.key} className="bg-white border border-stone-200 rounded-3xl p-4 sm:p-5">
                                                        <div className="flex gap-4">
                                                            <div className="w-20 sm:w-24 aspect-[2/3] book-cover relative overflow-hidden bg-stone-200 flex-shrink-0">
                                                                {item.book.cover ? <img src={item.book.cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <div className="absolute inset-0 flex items-center justify-center"><Book className="text-stone-400" size={22}/></div>}
                                                            </div>
                                                            <div className="flex-1 min-w-0">
                                                                <p className="text-sm text-stone-500"><span className="font-bold text-stone-800">{item.friend.name}</span> {item.kind === 'finished' ? 'las uit' : 'leest'}</p>
                                                                <p className="font-extrabold text-stone-800 text-lg leading-tight mt-0.5">{item.book.title}</p>
                                                                <p className="text-sm text-stone-500">{item.book.author}</p>
                                                                {item.kind === 'finished' ? (
                                                                    <>
                                                                        {item.book.rating > 0 && <div className="flex gap-0.5 mt-2">{[1, 2, 3, 4, 5].map(n => <Star key={n} size={14} className={n <= item.book.rating ? 'text-amber-500 fill-amber-500' : 'text-stone-300'} />)}</div>}
                                                                        {item.book.review && <p className="text-sm text-stone-600 mt-2 line-clamp-3">"{item.book.review}"</p>}
                                                                    </>
                                                                ) : (
                                                                    <div className="mt-2 max-w-xs"><div className="flex justify-between text-[11px] font-bold text-stone-500 mb-1"><span>{item.book.pagesRead} / {item.book.totalPages || '?'}</span><span>{pct}%</span></div><div className="w-full bg-stone-200 rounded-full h-1.5"><div className="h-full bg-amber-500 rounded-full" style={{ width: `${pct}%` }}></div></div></div>
                                                                )}
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-4">
                                                            {EMOJIS.slice(0, 3).map(e => {
                                                                const count = itemReactions.filter(r => r.emoji === e && !r.text).length;
                                                                const mine = itemReactions.some(r => r.emoji === e && !r.text && r.fromUid === user.uid);
                                                                return <button key={e} onClick={() => handleReactEmoji(item, e)} className={`px-2.5 py-1 rounded-full text-sm border ${mine ? 'bg-amber-50 border-amber-300' : 'bg-stone-50 border-stone-200 hover:border-stone-400'}`} aria-pressed={mine}>{e}{count ? <span className="text-xs font-bold text-stone-600 ml-1">{count}</span> : null}</button>;
                                                            })}
                                                            <button onClick={() => handleWantToRead(item)} className="px-3 py-1 rounded-full text-xs font-bold border bg-stone-50 border-stone-200 hover:border-amber-400 text-stone-700 flex items-center gap-1"><BookmarkPlus size={13}/> Wil ik ook lezen</button>
                                                        </div>
                                                        {itemReactions.filter(r => r.text).length > 0 && (
                                                            <div className="mt-3 space-y-1">
                                                                {itemReactions.filter(r => r.text).slice(0, 5).reverse().map(r => <p key={r.id} className="text-sm text-stone-700"><span className="font-bold">{r.fromName}</span> {r.text}</p>)}
                                                            </div>
                                                        )}
                                                        <form onSubmit={(e) => { e.preventDefault(); handleComment(item); }} className="flex gap-2 mt-3">
                                                            <input value={commentDrafts[item.key] || ''} onChange={e => setCommentDrafts(d => ({ ...d, [item.key]: e.target.value }))} placeholder={`Reageer op ${item.friend.name}...`} className="flex-1 border border-stone-200 rounded-xl px-3 py-2 bg-stone-50 outline-none text-sm" />
                                                            <button type="submit" disabled={!(commentDrafts[item.key] || '').trim()} className="bg-amber-500 text-white px-3 rounded-xl disabled:opacity-40" aria-label="Versturen"><Send size={16}/></button>
                                                        </form>
                                                    </article>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {displayCommunityUsers.length > 0 && (
                                        <section>
                                            <h3 className="font-extrabold text-stone-800 mb-3">Lezers</h3>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                {displayCommunityUsers.map(u => {
                                                    const isF = following.includes(u.uid);
                                                    return (
                                                        <div key={u.uid} className="bg-white border border-stone-200 rounded-2xl p-3 flex items-center gap-3">
                                                            <div className="w-10 h-10 rounded-full bg-stone-200 flex items-center justify-center font-extrabold text-stone-600">{(u.name || '?').charAt(0).toUpperCase()}</div>
                                                            <p className="font-bold text-stone-800 flex-1 truncate">{u.name}</p>
                                                            <button onClick={() => handleToggleFollow(u.uid)} className={`text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 ${isF ? 'bg-stone-100 text-stone-700 border border-stone-200' : 'bg-amber-500 text-white'}`}>{isF ? <><UserMinus size={13}/> Ontvolgen</> : <><UserPlus size={13}/> Volgen</>}</button>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </section>
                                    )}
                                </div>
                            );
                        })()}

                        {activeTab === 'uitdagingen' && (() => {
                            const st = computeReaderStats(myBooks, myLogs);
                            const list = BADGES.map(b => { const value = st[b.stat] || 0; return { ...b, value, earned: value >= b.target, ratio: Math.min(1, value / b.target) }; });
                            const earned = list.filter(b => b.earned);
                            const nextUp = list.filter(b => !b.earned).sort((a, b) => b.ratio - a.ratio).slice(0, 3);
                            return (
                                <div className="max-w-5xl mx-auto space-y-8">
                                    <div>
                                        <h2 className="text-3xl sm:text-5xl font-bold text-stone-800">Badges</h2>
                                        <p className="text-stone-600 mt-2">Je hebt er {earned.length} van de {list.length} verdiend.</p>
                                    </div>

                                    {(() => {
                                        const mc = computeMonthlyChallenge(myBooks, myLogs);
                                        return (
                                            <section className={`rounded-3xl p-5 sm:p-6 ${mc.done ? 'brand-tile text-white' : 'bg-white border border-stone-200'}`}>
                                                <p className={`text-sm font-bold ${mc.done ? 'text-white/85' : 'text-amber-600'}`}>Uitdaging van {mc.monthName}</p>
                                                <h3 className={`text-2xl font-extrabold mt-1 ${mc.done ? 'text-white' : 'text-stone-800'}`}>{mc.title}</h3>
                                                <p className={`mt-1 ${mc.done ? 'text-white/90' : 'text-stone-600'}`}>{mc.desc}</p>
                                                <div className={`w-full rounded-full h-2.5 mt-4 overflow-hidden ${mc.done ? 'bg-black/20' : 'bg-stone-200'}`}><div className="h-full rounded-full" style={{ width: `${Math.round(mc.ratio * 100)}%`, backgroundColor: mc.done ? '#FFFFFF' : '#F59E0B' }}></div></div>
                                                <p className={`text-sm font-bold mt-2 ${mc.done ? 'text-white' : 'text-stone-500'}`}>{mc.done ? 'Gehaald! 🎉' : `${Math.min(mc.value, mc.target).toLocaleString('nl-BE')} / ${mc.target.toLocaleString('nl-BE')}, nog ${mc.daysLeft} dag${mc.daysLeft === 1 ? '' : 'en'} deze maand`}</p>
                                            </section>
                                        );
                                    })()}

                                    {nextUp.length > 0 && (
                                        <section>
                                            <h3 className="text-xl font-bold text-stone-800 mb-3">Bijna binnen</h3>
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                                {nextUp.map(b => {
                                                    const Icon = b.icon;
                                                    return (
                                                        <div key={b.id} className="bg-white border border-stone-200 rounded-2xl p-4 flex gap-3 items-center">
                                                            <div className="medal-locked w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0"><Icon size={20}/></div>
                                                            <div className="flex-1 min-w-0">
                                                                <p className="font-bold text-stone-800 leading-tight">{b.name}</p>
                                                                <p className="text-xs text-stone-500 mb-1.5">{b.desc}</p>
                                                                <div className="w-full bg-stone-200 rounded-full h-1.5"><div className="h-full bg-orange-500 rounded-full" style={{ width: `${Math.round(b.ratio * 100)}%` }}></div></div>
                                                                <p className="text-[11px] font-bold text-stone-500 mt-1">{Math.min(b.value, b.target).toLocaleString('nl-BE')} / {b.target.toLocaleString('nl-BE')}</p>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </section>
                                    )}

                                    <section>
                                        <h3 className="text-xl font-bold text-stone-800 mb-3">Alle badges</h3>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                                            {list.map(b => {
                                                const Icon = b.icon;
                                                return (
                                                    <div key={b.id} className={`rounded-2xl p-4 text-center border ${b.earned ? 'bg-white border-orange-300' : 'bg-stone-50 border-stone-200'}`}>
                                                        <div className={`${b.earned ? 'medal' : 'medal-locked'} w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3`}><Icon size={26}/></div>
                                                        <p className={`font-bold leading-tight ${b.earned ? 'text-stone-800' : 'text-stone-500'}`}>{b.name}</p>
                                                        <p className="text-xs text-stone-500 mt-1">{b.desc}</p>
                                                        {!b.earned && <p className="text-[11px] font-bold text-stone-400 mt-2">{Math.min(b.value, b.target).toLocaleString('nl-BE')} / {b.target.toLocaleString('nl-BE')}</p>}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </section>
                                </div>
                            );
                        })()}

                        {activeTab === 'changelog' && (
                            <div className="max-w-3xl mx-auto space-y-6">
                                <h2 className="text-3xl font-black flex items-center gap-3"><History className="text-amber-500" size={36}/> Versiegeschiedenis</h2>
                                <div className="bg-white rounded-3xl p-6 shadow-md border border-stone-200">
                                    <div className="space-y-8">
                                        {CHANGELOG.map((log, index) => (
                                            <div key={index} className="relative pl-6 border-l-2 border-stone-200">
                                                <div className="absolute w-4 h-4 bg-amber-500 rounded-full -left-[9px] top-1"></div>
                                                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 mb-3"><h3 className="text-xl font-bold">Versie {log.version}</h3><span className="text-xs font-bold text-stone-500 bg-stone-100 px-3 py-1 rounded-full self-start sm:self-auto">{log.date}</span></div>
                                                <ul className="list-disc ml-4 text-stone-600 font-medium text-sm sm:text-base">{log.changes.map((change, cIdx) => <li key={cIdx}>{change}</li>)}</ul>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'admin' && userData.role === 'admin' && !impersonatedUser && (
                            <div className="max-w-5xl mx-auto space-y-6">
                                <h2 className="text-3xl font-black flex items-center gap-3"><Shield className="text-red-500" size={36}/> Systeem Beheer</h2>
                                
                                <div className="bg-white rounded-3xl shadow-md overflow-hidden">
                                    <div className="hidden md:block overflow-x-auto">
                                        <table className="w-full text-left">
                                            <thead className="bg-stone-100 text-stone-600 text-sm"><tr><th className="p-4">Naam</th><th className="p-4">Email</th><th className="p-4">Rol</th><th className="p-4 text-right">Acties</th></tr></thead>
                                            <tbody>
                                                {allUsers.map(u => (
                                                    <tr key={u.uid} className="border-t border-stone-100 hover:bg-stone-50">
                                                        <td className="p-4 font-bold">{u.name}</td>
                                                        <td className="p-4 text-sm text-stone-600">{u.email}</td>
                                                        <td className="p-4"><span className={`px-3 py-1 rounded-full text-xs font-bold ${u.role === 'admin' ? 'bg-red-100 text-red-700' : 'bg-stone-200 text-stone-700'}`}>{u.role}</span></td>
                                                        <td className="p-4 flex justify-end gap-2">
                                                            {u.uid !== user.uid && (
                                                                <>
                                                                    <button onClick={() => { setImpersonatedUser(u); switchTab('schappen'); }} className="text-xs flex items-center gap-1 bg-stone-900 text-white px-2 py-1.5 rounded-lg"><ArrowLeftRight size={14}/> Samenvoegen</button>
                                                                    <button onClick={() => toggleAdminRole(u.uid, u.role)} className="text-xs flex items-center gap-1 bg-white border border-stone-300 text-stone-700 px-2 py-1.5 rounded-lg hover:bg-stone-100 font-medium"><Shield size={14}/> {u.role === 'admin' ? 'Maak User' : 'Maak Admin'}</button>
                                                                </>
                                                            )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                    <div className="block md:hidden divide-y divide-stone-100">
                                        {allUsers.map(u => (
                                            <div key={u.uid} className="p-4 flex flex-col gap-2 sm:gap-3">
                                                <div className="flex justify-between items-start">
                                                    <div className="flex-1 min-w-0 mr-3">
                                                        <p className="font-bold text-base text-stone-800 truncate">{u.name}</p>
                                                        <p className="text-xs text-stone-500 truncate">{u.email}</p>
                                                    </div>
                                                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${u.role === 'admin' ? 'bg-red-100 text-red-700' : 'bg-stone-200 text-stone-700'}`}>{u.role.toUpperCase()}</span>
                                                </div>
                                                {u.uid !== user.uid && (
                                                    <div className="flex gap-2 mt-1">
                                                        <button onClick={() => { setImpersonatedUser(u); switchTab('schappen'); }} className="flex-1 flex justify-center items-center gap-1 bg-stone-900 text-white py-2 rounded-lg text-xs font-bold shadow-sm"><ArrowLeftRight size={14}/> Samenvoegen</button>
                                                        <button onClick={() => toggleAdminRole(u.uid, u.role)} className="flex-1 flex justify-center items-center gap-1 bg-white border border-stone-300 text-stone-700 py-2 rounded-lg hover:bg-stone-100 text-xs font-bold"><Shield size={14}/> {u.role === 'admin' ? 'Maak User' : 'Maak Admin'}</button>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                
                                {/* HET SYSTEEM LOGBOEK */}
                                <div className="bg-white rounded-3xl shadow-md overflow-hidden p-5 sm:p-6 border border-stone-200">
                                    <h3 className="text-2xl font-black mb-4 flex items-center gap-2 text-stone-800"><Activity className="text-amber-500" size={28}/> Systeem Logboek (Live)</h3>
                                    <p className="text-sm text-stone-500 mb-6">Een overzicht van alle acties uitgevoerd door gebruikers in de app.</p>
                                    
                                    <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2 hide-scrollbar">
                                        {activityLogs.length === 0 ? (
                                            <p className="text-stone-500 font-medium">Nog geen recente activiteit geregistreerd.</p>
                                        ) : (
                                            activityLogs.map(log => (
                                                <div key={log.id} className="flex gap-4 items-start p-3 bg-stone-50 rounded-xl border border-stone-200 hover:border-amber-300 transition-colors">
                                                    <div className="bg-amber-100 text-amber-600 p-2.5 rounded-xl flex-shrink-0">
                                                        <Activity size={18}/>
                                                    </div>
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-sm text-stone-700 leading-tight">
                                                            <span className="font-bold text-stone-900">{log.userName}</span> {formatLogAction(log)}
                                                        </p>
                                                        <p className="text-[10px] font-bold text-stone-400 mt-1 uppercase tracking-wider">
                                                            {new Date(log.timestamp).toLocaleDateString('nl-NL')} om {new Date(log.timestamp).toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'})}
                                                        </p>
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </main>
            </div>

            {/* Leesclub: vrienden uitnodigen */}
            {clubInvite && (
                <div className="fixed inset-0 bg-black/70 flex items-end sm:items-center justify-center sm:p-4 z-[130] backdrop-blur-sm" onClick={() => setClubInvite(null)}>
                    <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-2xl p-5 animate-fade-in max-h-[90dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-1">
                            <h3 className="text-xl font-extrabold text-stone-800">{clubInvite.book ? 'Samen lezen' : 'Vrienden uitnodigen'}</h3>
                            <button onClick={() => setClubInvite(null)} className="text-stone-400 p-1.5" aria-label="Sluiten"><X size={22}/></button>
                        </div>
                        {clubInvite.book && <p className="text-sm text-stone-500 mb-4">Start een leesclub voor "{clubInvite.book.title}". Je vrienden zien je voortgang en kunnen meepraten.</p>}
                        {(() => {
                            const club = clubInvite.clubId ? clubs.find(c => c.id === clubInvite.clubId) : null;
                            const candidates = displayCommunityUsers.filter(u => !club || !(club.members || []).includes(u.uid));
                            return candidates.length === 0 ? (
                                <p className="text-sm text-stone-500 bg-stone-50 border border-stone-200 rounded-xl p-3 mb-4">Nog geen vrienden om uit te nodigen. Vrienden verschijnen zodra ze jouw e-mailadres toevoegen in hun privacy-instellingen (Beheer).{clubInvite.book ? ' Je kan de club ook alleen starten en later mensen uitnodigen.' : ''}</p>
                            ) : (
                                <div className="space-y-2 mb-4">
                                    {candidates.map(u => {
                                        const on = inviteSelection.includes(u.uid);
                                        return (
                                            <label key={u.uid} className={`flex items-center gap-3 p-2.5 rounded-xl border cursor-pointer ${on ? 'border-amber-400 bg-amber-50' : 'border-stone-200 bg-stone-50'}`}>
                                                <input type="checkbox" checked={on} onChange={() => setInviteSelection(sel => on ? sel.filter(x => x !== u.uid) : [...sel, u.uid])} className="w-4 h-4 accent-amber-500" />
                                                <span className="font-bold text-stone-800">{u.name}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                        <button onClick={clubInvite.book ? handleCreateClub : handleInviteMore} disabled={!clubInvite.book && !inviteSelection.length} className="w-full bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl font-bold disabled:opacity-50">
                            {clubInvite.book ? (inviteSelection.length ? `Start leesclub met ${inviteSelection.length} vriend${inviteSelection.length > 1 ? 'en' : ''}` : 'Start leesclub') : 'Uitnodigen'}
                        </button>
                    </div>
                </div>
            )}

            {/* Heb ik dit al? */}
            {checkScanOpen && <IsbnScanner onDetected={handleCheckIsbn} onClose={() => setCheckScanOpen(false)} />}
            {checkResult && <HaveItModal result={checkResult} shelves={shelves} onClose={() => setCheckResult(null)} onScanAgain={() => { setCheckResult(null); setCheckScanOpen(true); }} onAddWishlist={handleCheckAddWishlist} onAddShelf={handleCheckAddShelf} onOpenBook={(b) => openBook(b)} />}

            {/* Wat lees ik hierna? */}
            {isWhatNextOpen && <WhatNextModal books={myBooks.concat(impBooks)} shelves={shelves} onClose={() => setIsWhatNextOpen(false)} onOpenBook={openBook} />}

            {/* Mobiele tabbalk onderaan */}
            <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-stone-900 bottom-bar border-t border-white/5 shadow-[0_-8px_24px_-10px_rgba(0,0,0,.6)]" aria-label="Hoofdmenu">
                <div className="grid grid-cols-5 items-end px-2 pt-1.5">
                    {[['alle', 'Boeken', BookOpen], ['schappen', 'Kast', Library]].map(([tab, label, Icon]) => (
                        <button key={tab} onClick={() => switchTab(tab)} className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${activeTab === tab ? 'text-amber-400' : 'text-stone-400'}`} aria-current={activeTab === tab ? 'page' : undefined}><Icon size={22}/>{label}</button>
                    ))}
                    <div className="flex justify-center">
                        <button onClick={() => openAddBookModal(true)} className="scan-fab -mt-6 w-[60px] h-[60px] rounded-full flex items-center justify-center text-white border-4 border-stone-900" aria-label="Boek scannen"><ScanBarcode size={26}/></button>
                    </div>
                    <button onClick={() => switchTab('kalender')} className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${activeTab === 'kalender' ? 'text-amber-400' : 'text-stone-400'}`} aria-current={activeTab === 'kalender' ? 'page' : undefined}><CalendarDays size={22}/>Kalender</button>
                    <button onClick={() => setIsMobileMenuOpen(true)} className={`flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold ${['alle', 'schappen', 'kalender'].includes(activeTab) ? 'text-stone-400' : 'text-amber-400'}`}><Menu size={22}/>Meer</button>
                </div>
            </nav>

            {/* ISBN Scanner */}
            {isScannerOpen && <IsbnScanner onDetected={handleIsbnDetected} onClose={() => setIsScannerOpen(false)} />}

            {/* Boek Toevoegen Modal */}
            {isBookModalOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-2 sm:p-4 z-[90] backdrop-blur-sm">
                    <div className="bg-white rounded-2xl sm:rounded-3xl w-full max-w-lg shadow-2xl flex flex-col max-h-[95vh]">
                        <div className="flex justify-between items-center p-4 border-b border-stone-100 bg-stone-50 flex-shrink-0">
                            <h3 className="text-xl font-black text-stone-800">Boek Toevoegen</h3>
                            <button onClick={closeAddBookModal} className="text-stone-400 hover:text-stone-700 bg-white p-1.5 rounded-full shadow-sm"><X size={20} /></button>
                        </div>
                        <div className="p-4 overflow-y-auto hide-scrollbar">

                            <form ref={addBookFormRef} onSubmit={handleAddBook} className={`space-y-3 relative ${titleSuggestions.length > 0 || isSearchingTitle ? 'pb-48' : ''}`}>

                                {/* ISBN SCANNEN + KAFT VOORBEELD */}
                                <div className="flex gap-3 items-stretch">
                                    <div className="w-20 h-28 flex-shrink-0 rounded-xl overflow-hidden border-2 border-stone-200 bg-stone-100 relative shadow-sm">
                                        {newBook.cover ? (
                                            <>
                                                <img src={newBook.cover} alt="kaft" className="w-full h-full object-cover" onError={() => setNewBook(p => ({ ...p, cover: '' }))} />
                                                <button type="button" onClick={() => setNewBook(p => ({ ...p, cover: '' }))} className="absolute top-1 right-1 bg-black/60 text-white rounded-full p-0.5" title="Kaft verwijderen"><X size={12}/></button>
                                            </>
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center text-stone-300">{isLookingUpIsbn ? <Loader2 className="animate-spin text-amber-500" size={22}/> : <Book size={24}/>}</div>
                                        )}
                                    </div>
                                    <div className="flex-1 flex flex-col gap-2 justify-center">
                                        <button type="button" onClick={() => setIsScannerOpen(true)} disabled={isLookingUpIsbn} className="w-full flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl font-black shadow-md text-sm transition-colors disabled:opacity-60">
                                            {isLookingUpIsbn ? <><Loader2 size={18} className="animate-spin"/> Boek opzoeken...</> : <><ScanBarcode size={18}/> Scan ISBN-barcode</>}
                                        </button>
                                        <div className="flex flex-wrap gap-2">
                                            <CoverPhotoButton onCover={(cover) => setNewBook(p => ({ ...p, cover }))} />
                                            {newBook.title && (
                                                <a href={`https://www.google.be/search?tbm=isch&q=${encodeURIComponent('boek cover ' + newBook.title)}`} target="_blank" rel="noopener noreferrer" className="text-[10px] bg-blue-50 text-blue-600 hover:bg-blue-100 px-2 py-1.5 rounded-md border border-blue-200 font-bold flex items-center transition-colors shadow-sm">
                                                    <Search size={12} className="mr-1"/> Kaft op Google
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {duplicateOfNew && (
                                    <div className="bg-orange-50 border border-orange-200 text-orange-800 rounded-xl p-3 text-xs font-bold flex gap-2 items-start">
                                        <AlertCircle size={16} className="flex-shrink-0 mt-0.5"/>
                                        <span>Let op: je hebt "{duplicateOfNew.title}" al{duplicateOfNew.shelfId === 'wishlist' ? ' op je wensenlijst' : (shelves.find(s => s.id === duplicateOfNew.shelfId) ? ` in schap "${shelves.find(s => s.id === duplicateOfNew.shelfId).name}"` : '')}{duplicateOfNew._owner ? ` (van ${duplicateOfNew._owner})` : ''}.</span>
                                    </div>
                                )}
                                
                                <div className="sm:col-span-2">
                                    <label className="block text-xs font-bold text-stone-700 mb-2">Formaat</label>
                                    <div className="flex gap-2">
                                        {['fysiek', 'ebook', 'audio'].map(fmt => (
                                            <button type="button" key={fmt} onClick={() => setNewBook({...newBook, format: fmt})} 
                                                className={`flex-1 flex justify-center items-center gap-1 sm:gap-2 py-2.5 rounded-xl text-xs font-bold border-2 transition-all ${newBook.format === fmt ? 'bg-amber-100 border-amber-500 text-amber-900 shadow-sm' : 'bg-white border-stone-200 text-stone-500 hover:border-stone-300'}`}>
                                                {fmt === 'fysiek' && <Book size={16}/>}
                                                {fmt === 'ebook' && <Tablet size={16}/>}
                                                {fmt === 'audio' && <Headphones size={16}/>}
                                                <span className="capitalize">{fmt === 'audio' ? 'Audioboek' : fmt}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
                                    <div className="sm:col-span-2 relative">
                                        <label className="block text-xs font-bold text-stone-700 mb-1">Titel (typt voor suggesties) *</label>
                                        <input type="text" required value={newBook.title} onChange={handleTitleChange} className={`w-full border-2 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm transition-colors ${apiLimitError ? 'border-red-400' : 'border-stone-200 focus:border-amber-400'}`} placeholder="Bijv. De Hobbit" />
                                        
                                        {isSearchingTitle && !apiLimitError && (
                                            <div className="absolute z-[100] left-0 right-0 top-full mt-2 bg-white border-2 border-amber-300 rounded-xl shadow-2xl p-4 text-center">
                                                <div className="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto mb-2"></div>
                                                <p className="text-xs font-bold text-amber-700">Boeken zoeken...</p>
                                            </div>
                                        )}

                                        {titleSuggestions.length > 0 && !apiLimitError && (
                                            <div className="absolute z-[100] left-0 right-0 top-full mt-2 bg-white border-2 border-amber-400 rounded-xl shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
                                                <div className="bg-amber-50 px-3 py-2 border-b border-amber-200">
                                                    <p className="text-[10px] font-black text-amber-800 uppercase tracking-wider">Kies een boek uit de lijst</p>
                                                </div>
                                                {titleSuggestions.map((item, idx) => (
                                                    <div key={idx} onClick={() => selectTitleSuggestion(item)} className="px-3 py-3 hover:bg-amber-50 cursor-pointer border-b border-stone-100 last:border-0 flex items-center gap-3 transition-colors">
                                                        {item.cover ? (
                                                            <img src={item.cover} alt="cover" className="w-8 h-12 object-cover rounded shadow-sm border border-stone-200" />
                                                        ) : (
                                                            <div className="w-8 h-12 bg-stone-100 flex items-center justify-center rounded shadow-sm border border-stone-200"><Book size={14} className="text-stone-400"/></div>
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <p className="font-bold text-sm text-stone-800 truncate">{item.title}</p>
                                                            <p className="text-xs text-stone-500 truncate">{item.author || 'Onbekende auteur'}</p>
                                                        </div>
                                                        <Plus size={16} className="text-amber-500 flex-shrink-0 opacity-50" />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    <div><label className="block text-xs font-bold text-stone-700 mb-1">Auteur</label><input type="text" value={newBook.author} onChange={e => setNewBook({...newBook, author: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm" placeholder="Auteur" /></div>
                                    <div><label className="block text-xs font-bold text-stone-700 mb-1">ISBN</label><input type="text" inputMode="numeric" value={newBook.isbn || ''} onChange={e => setNewBook({...newBook, isbn: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm font-mono" placeholder="978..." /></div>
                                    
                                    <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-stone-700 mb-1">Reeks / Serie</label>
                                            <input type="text" value={newBook.seriesName} onChange={e => setNewBook({...newBook, seriesName: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm" placeholder="Bijv. Harry Potter" />
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-700 mb-1">Deelnummer</label>
                                            <input type="text" value={newBook.seriesNumber} onChange={e => setNewBook({...newBook, seriesNumber: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm" placeholder="Bijv. 3" />
                                        </div>
                                    </div>
                                    
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-bold text-stone-700 mb-1">Tags / Genres</label>
                                        <input type="text" value={newBook.tags} onChange={e => setNewBook({...newBook, tags: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm" placeholder="Bijv. Thriller, Magie (gescheiden met komma)" />
                                    </div>

                                    <div className="sm:col-span-2"><label className="block text-xs font-bold text-stone-700 mb-1">Afbeelding URL (optioneel)</label><input type="text" value={newBook.cover} onChange={e => setNewBook({...newBook, cover: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 focus:bg-white outline-none text-sm" placeholder="https://link-naar-plaatje.jpg" /></div>
                                    <div><label className="block text-xs font-bold text-stone-700 mb-1">Totaal {newBook.format === 'audio' ? 'Minuten' : "Pagina's"}</label><input type="number" value={newBook.totalPages} onChange={e => setNewBook({...newBook, totalPages: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 outline-none text-sm" placeholder={newBook.format === 'audio' ? '600' : '300'} /></div>
                                    <div><label className="block text-xs font-bold text-stone-700 mb-1">{newBook.format === 'audio' ? 'Geluisterde Minuten' : 'Al Gelezen'}</label><input type="number" value={newBook.pagesRead} onChange={e => setNewBook({...newBook, pagesRead: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 bg-stone-50 outline-none text-sm" placeholder="0" /></div>
                                    <div className="sm:col-span-2">
                                        <label className="block text-xs font-bold text-stone-700 mb-1">Plaats in Schap of Lijst *</label>
                                        <select required value={newBook.shelfId} onChange={e => setNewBook({...newBook, shelfId: e.target.value})} className="w-full border-2 border-stone-200 rounded-lg px-3 py-2 font-bold bg-white outline-none text-sm">
                                            <option value="" disabled>Kies een locatie...</option>
                                            <option value="wishlist" className="text-amber-600 font-black">⭐ Wensenlijst</option>
                                            <optgroup label="Mijn Schappen">
                                                {[...myShelves].sort((a,b)=>(a.order||0)-(b.order||0)).map(s => <option key={s.id} value={s.id}>📚 {s.name}</option>)}
                                            </optgroup>
                                            {impShelves.length > 0 && (
                                                <optgroup label={`Schappen van ${impersonatedUser.name}`}>
                                                    {[...impShelves].sort((a,b)=>(a.order||0)-(b.order||0)).map(s => <option key={s.id} value={s.id}>📚 {s.name}</option>)}
                                                </optgroup>
                                            )}
                                        </select>
                                    </div>
                                    
                                    <div className="sm:col-span-2 mt-2 bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                                        <label className="flex items-center gap-2 text-sm font-bold text-blue-900 cursor-pointer">
                                            <input type="checkbox" checked={newBook.isBorrowed || false} onChange={e => setNewBook({...newBook, isBorrowed: e.target.checked})} className="w-5 h-5 accent-blue-600 cursor-pointer" />
                                            Ik heb dit boek geleend
                                        </label>
                                        {newBook.isBorrowed && (
                                            <div className="flex flex-col gap-4 mt-4 animate-fade-in border-t border-blue-200/50 pt-4">
                                                <div className="flex flex-col sm:flex-row gap-4">
                                                    <div className="flex-1">
                                                        <label className="block text-xs font-bold text-blue-800 mb-1">Van een bibliotheek?</label>
                                                        <select value={newBook.borrowedLibraryId || ''} onChange={e => setNewBook({...newBook, borrowedLibraryId: e.target.value, borrowedPerson: ''})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm font-bold text-blue-900">
                                                            <option value="">-- Geen / Kies --</option>
                                                            {allLibraries.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                                        </select>
                                                    </div>
                                                    <div className="flex items-center justify-center pt-5">
                                                        <span className="text-xs font-bold text-blue-400 uppercase">OF</span>
                                                    </div>
                                                    <div className="flex-1">
                                                        <label className="block text-xs font-bold text-blue-800 mb-1">Van een persoon?</label>
                                                        <input type="text" value={newBook.borrowedPerson || ''} onChange={e => setNewBook({...newBook, borrowedPerson: e.target.value, borrowedLibraryId: ''})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm" placeholder="Naam vriend(in)..." />
                                                    </div>
                                                </div>

                                                {/* Nieuwe velden voor Bibliotheek datums */}
                                                {newBook.borrowedLibraryId && (
                                                    <div className="flex gap-4 border-t border-blue-200/50 pt-4 mt-2">
                                                        <div className="flex-1">
                                                            <label className="block text-[10px] uppercase tracking-wider font-bold text-blue-800 mb-1">Uitleendatum</label>
                                                            <input type="date" value={newBook.borrowedStartDate || ''} onChange={e => setNewBook({...newBook, borrowedStartDate: e.target.value})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm font-bold text-stone-700" />
                                                        </div>
                                                        <div className="flex-1">
                                                            <label className="block text-[10px] uppercase tracking-wider font-bold text-red-600 mb-1">Binnenbrengen op</label>
                                                            <input type="date" value={newBook.borrowedDueDate || ''} onChange={e => setNewBook({...newBook, borrowedDueDate: e.target.value})} className="w-full border border-red-300 rounded-lg px-3 py-2 bg-red-50 outline-none text-sm font-bold text-stone-700" />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-stone-100">
                                    <button type="button" onClick={closeAddBookModal} className="px-4 py-2 font-bold hover:bg-stone-100 rounded-lg text-sm">Annuleren</button>
                                    <button type="button" onClick={() => {
                                        const form = addBookFormRef.current;
                                        if (!form) return;
                                        if (!form.reportValidity()) return;
                                        scanNextRef.current = true;
                                        handleAddBook({ preventDefault: () => {} });
                                    }} disabled={!newBook.shelfId || !newBook.title} className="px-4 py-2 bg-stone-900 text-white font-bold rounded-lg shadow-md text-sm flex items-center gap-1 disabled:opacity-50"><ScanBarcode size={14}/> Opslaan & volgende</button>
                                    <button type="submit" onClick={() => { scanNextRef.current = false; }} disabled={!newBook.shelfId || !newBook.title} className="px-6 py-2 bg-amber-500 text-white font-bold rounded-lg shadow-md text-sm disabled:opacity-50">Opslaan</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* View/Edit Book Modal */}
            {selectedBook && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-2 sm:p-4 z-[90] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row h-[90vh] md:h-auto md:max-h-[90vh]">
                        
                        <div className="md:w-2/5 bg-stone-100 relative h-48 md:h-auto border-r border-stone-200 flex-shrink-0">
                            {selectedBook.cover ? (<img src={selectedBook.cover} alt={selectedBook.title} className="w-full h-full object-cover" />) : (<div className="w-full h-full flex items-center justify-center bg-stone-200 text-stone-400 p-6"><Book size={64} /></div>)}
                            <button onClick={() => { setSelectedBook(null); setIsEditingBook(false); }} className="md:hidden absolute top-4 right-4 text-white bg-black/40 p-2 rounded-full"><X size={20} /></button>
                            {selectedBook.shelfId === 'wishlist' && <div className="absolute top-4 left-4 bg-amber-500 text-white px-3 py-1 rounded-full font-bold text-xs shadow-md">Wensenlijst</div>}
                            {selectedBook._owner && <div className="absolute bottom-4 left-4 right-4 bg-purple-600/90 backdrop-blur-md text-white px-3 py-2 rounded-xl font-bold text-xs shadow-lg text-center">Boek van {selectedBook._owner}</div>}
                        </div>
                        
                        <div className="p-0 flex flex-col bg-white overflow-hidden md:w-3/5 flex-1">
                            
                            <div className="p-5 md:p-6 pb-0 border-b border-stone-100 flex-shrink-0">
                                <div className="flex justify-between items-start mb-4">
                                    <div className="flex-1 pr-2">
                                        <h3 className="text-xl sm:text-2xl font-black mb-1 leading-tight">{selectedBook.title}</h3>
                                        
                                        {selectedBook.seriesName && (
                                            <div className="inline-block bg-orange-100 text-orange-700 px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider mb-2 border border-orange-200 shadow-sm">
                                                {selectedBook.seriesName} {selectedBook.seriesNumber ? `(Deel ${selectedBook.seriesNumber})` : ''}
                                            </div>
                                        )}
                                        
                                        <p className="text-base sm:text-lg text-stone-500 font-medium">{selectedBook.author}</p>
                                        
                                        {selectedBook.tags && !isEditingBook && (
                                            <div className="flex flex-wrap gap-1 mt-2">
                                                {selectedBook.tags.split(',').map(tag => tag.trim()).filter(Boolean).map((tag, i) => (
                                                    <span key={i} className="bg-stone-100 text-stone-600 px-2 py-1 rounded border border-stone-200 text-[10px] font-bold flex items-center gap-1"><Tag size={10}/> {tag}</span>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    <div className="flex items-center gap-1 sm:gap-2">
                                        {userData && userData.role === 'admin' && !isEditingBook && (
                                            <button onClick={() => setAdminPushData({ isOpen: true, type: 'book', item: selectedBook, targetUid: '', targetShelfId: '', includeBooks: true })} className="flex items-center gap-1 bg-blue-100 hover:bg-blue-200 text-blue-800 px-3 py-2 rounded-xl font-bold transition-colors text-sm">
                                                <SendToBack size={16}/> <span className="hidden sm:inline">Push</span>
                                            </button>
                                        )}

                                        {!isEditingBook && (
                                            <button onClick={() => { setEditBookData(selectedBook); setIsEditingBook(true); }} className="flex items-center gap-1 bg-stone-100 hover:bg-stone-200 text-stone-700 px-3 py-2 rounded-xl font-bold transition-colors text-sm">
                                                <Edit3 size={16}/> <span>Bewerk</span>
                                            </button>
                                        )}
                                        <button onClick={() => { setSelectedBook(null); setIsEditingBook(false); }} className="hidden md:block bg-stone-100 hover:bg-stone-200 transition-colors p-2 rounded-xl"><X size={20} /></button>
                                    </div>
                                </div>
                                
                                {!isEditingBook && (
                                    <div className="flex gap-4 overflow-x-auto hide-scrollbar -mb-[1px]">
                                        <button onClick={() => setBookModalTab('overzicht')} className={`pb-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors ${bookModalTab === 'overzicht' ? 'border-amber-500 text-amber-600' : 'border-transparent text-stone-500 hover:text-stone-800'}`}>Overzicht</button>
                                        <button onClick={() => setBookModalTab('leessessie')} className={`pb-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-1 ${bookModalTab === 'leessessie' ? 'border-amber-500 text-amber-600' : 'border-transparent text-stone-500 hover:text-stone-800'}`}><Clock size={14}/> Leessessie</button>
                                        <button onClick={() => setBookModalTab('notities')} className={`pb-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-1 ${bookModalTab === 'notities' ? 'border-amber-500 text-amber-600' : 'border-transparent text-stone-500 hover:text-stone-800'}`}>Notities <span className="bg-stone-100 text-stone-500 text-[10px] px-1.5 py-0.5 rounded-full">{selectedBook.notes?.length || 0}</span></button>
                                        <button onClick={() => setBookModalTab('uitleen')} className={`pb-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-1 ${bookModalTab === 'uitleen' ? 'border-amber-500 text-amber-600' : 'border-transparent text-stone-500 hover:text-stone-800'}`}>
                                            Uitleenbeheer {selectedBook.lentTo && <div className="w-2 h-2 rounded-full bg-blue-500"></div>}
                                        </button>
                                    </div>
                                )}
                            </div>
                            
                            <div className="p-5 md:p-6 overflow-y-auto flex-1 flex flex-col bg-stone-50/50">
                                {isEditingBook && editBookData ? (
                                    <form onSubmit={handleUpdateBookDetails} className="bg-amber-50 p-5 rounded-2xl border border-amber-200 space-y-4">
                                        <div className="flex justify-between items-center mb-2">
                                            <h4 className="font-bold text-amber-900">Boekgegevens wijzigen</h4>
                                            <button type="button" onClick={() => setIsEditingBook(false)} className="text-amber-700 hover:text-amber-900"><X size={20}/></button>
                                        </div>
                                        
                                        <div className="mb-2">
                                            <label className="block text-xs font-bold text-stone-700 mb-2">Formaat</label>
                                            <div className="flex gap-2">
                                                {['fysiek', 'ebook', 'audio'].map(fmt => (
                                                    <button type="button" key={fmt} onClick={() => setEditBookData({...editBookData, format: fmt})} 
                                                        className={`flex-1 flex justify-center items-center gap-1 py-2 rounded-xl text-xs font-bold border-2 transition-all ${editBookData.format === fmt ? 'bg-amber-100 border-amber-500 text-amber-900 shadow-sm' : 'bg-white border-stone-200 text-stone-500 hover:border-stone-300'}`}>
                                                        {fmt === 'fysiek' && <Book size={14}/>}{fmt === 'ebook' && <Tablet size={14}/>}{fmt === 'audio' && <Headphones size={14}/>}
                                                        <span className="capitalize">{fmt === 'audio' ? 'Audioboek' : fmt}</span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div><label className="block text-xs font-bold text-stone-700 mb-1">Titel</label><input type="text" required value={editBookData.title} onChange={e => setEditBookData({...editBookData, title: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" /></div>
                                        <div><label className="block text-xs font-bold text-stone-700 mb-1">Auteur</label><input type="text" value={editBookData.author} onChange={e => setEditBookData({...editBookData, author: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" /></div>
                                        
                                        <div className="grid grid-cols-2 gap-3">
                                            <div><label className="block text-xs font-bold text-stone-700 mb-1">Reeks / Serie</label><input type="text" value={editBookData.seriesName || ''} onChange={e => setEditBookData({...editBookData, seriesName: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" placeholder="Harry Potter" /></div>
                                            <div><label className="block text-xs font-bold text-stone-700 mb-1">Deel</label><input type="text" value={editBookData.seriesNumber || ''} onChange={e => setEditBookData({...editBookData, seriesNumber: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" placeholder="3" /></div>
                                        </div>

                                        <div><label className="block text-xs font-bold text-stone-700 mb-1">Tags / Genres</label><input type="text" value={editBookData.tags || ''} onChange={e => setEditBookData({...editBookData, tags: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" placeholder="Bijv. Thriller, Spanning" /></div>
                                        <div><label className="block text-xs font-bold text-stone-700 mb-1">ISBN</label><input type="text" inputMode="numeric" value={editBookData.isbn || ''} onChange={e => setEditBookData({...editBookData, isbn: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none font-mono" placeholder="978..." /></div>
                                        <div>
                                            <label className="block text-xs font-bold text-stone-700 mb-1">Kaft</label>
                                            <div className="flex gap-3 items-start">
                                                <div className="w-14 h-20 flex-shrink-0 rounded-lg overflow-hidden border border-amber-200 bg-white flex items-center justify-center">
                                                    {editBookData.cover ? <img src={editBookData.cover} className="w-full h-full object-cover" /> : <Book size={18} className="text-stone-300"/>}
                                                </div>
                                                <div className="flex-1 space-y-2">
                                                    <input type="text" value={editBookData.cover && editBookData.cover.startsWith('data:') ? '(eigen foto)' : (editBookData.cover || '')} onChange={e => setEditBookData({...editBookData, cover: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none text-sm" placeholder="Afbeelding URL" />
                                                    <div className="flex flex-wrap gap-2">
                                                        <button type="button" onClick={handleRefetchCover} disabled={isRefetchingCover} className="text-[10px] bg-amber-100 text-amber-800 hover:bg-amber-200 px-2 py-1.5 rounded-md border border-amber-200 font-bold flex items-center gap-1 disabled:opacity-50">
                                                            {isRefetchingCover ? <Loader2 size={12} className="animate-spin"/> : <RefreshCw size={12}/>} Kaft zoeken
                                                        </button>
                                                        <CoverPhotoButton onCover={(cover) => setEditBookData(p => ({ ...p, cover }))} />
                                                        {editBookData.cover && <button type="button" onClick={() => setEditBookData(p => ({ ...p, cover: '' }))} className="text-[10px] text-red-500 hover:bg-red-50 px-2 py-1.5 rounded-md font-bold">Verwijder</button>}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                        
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className="block text-xs font-bold text-stone-700 mb-1">Locatie</label>
                                                <select required value={editBookData.shelfId} onChange={e => setEditBookData({...editBookData, shelfId: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none font-bold">
                                                    <option value="wishlist" className="text-amber-600">⭐ Wensenlijst</option>
                                                    <optgroup label="Mijn Schappen">
                                                        {[...myShelves].sort((a,b)=>(a.order||0)-(b.order||0)).map(s => <option key={s.id} value={s.id}>📚 {s.name}</option>)}
                                                    </optgroup>
                                                    {impShelves.length > 0 && (
                                                        <optgroup label={`Schappen van ${impersonatedUser.name}`}>
                                                            {[...impShelves].sort((a,b)=>(a.order||0)-(b.order||0)).map(s => <option key={s.id} value={s.id}>📚 {s.name}</option>)}
                                                        </optgroup>
                                                    )}
                                                </select>
                                            </div>
                                            <div><label className="block text-xs font-bold text-stone-700 mb-1">Totaal {editBookData.format === 'audio' ? 'Minuten' : "Pagina's"}</label><input type="number" value={editBookData.totalPages} onChange={e => setEditBookData({...editBookData, totalPages: e.target.value})} className="w-full border-2 border-white rounded-xl px-3 py-2 bg-white outline-none" /></div>
                                        </div>
                                        <div className="mt-2 bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                                            <label className="flex items-center gap-2 text-sm font-bold text-blue-900 cursor-pointer">
                                                <input type="checkbox" checked={editBookData.isBorrowed || false} onChange={e => setEditBookData({...editBookData, isBorrowed: e.target.checked})} className="w-5 h-5 accent-blue-600 cursor-pointer" />
                                                Ik heb dit boek geleend
                                            </label>
                                            {editBookData.isBorrowed && (
                                                <div className="flex flex-col gap-4 mt-4 animate-fade-in border-t border-blue-200/50 pt-4">
                                                    <div className="flex flex-col sm:flex-row gap-4">
                                                        <div className="flex-1">
                                                            <label className="block text-xs font-bold text-blue-800 mb-1">Van een bibliotheek?</label>
                                                            <select value={editBookData.borrowedLibraryId || ''} onChange={e => setEditBookData({...editBookData, borrowedLibraryId: e.target.value, borrowedPerson: ''})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm font-bold text-blue-900">
                                                                <option value="">-- Geen / Kies --</option>
                                                                {allLibraries.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                                            </select>
                                                        </div>
                                                        <div className="flex items-center justify-center pt-5">
                                                            <span className="text-xs font-bold text-blue-400 uppercase">OF</span>
                                                        </div>
                                                        <div className="flex-1">
                                                            <label className="block text-xs font-bold text-blue-800 mb-1">Van een persoon?</label>
                                                            <input type="text" value={editBookData.borrowedPerson || ''} onChange={e => setEditBookData({...editBookData, borrowedPerson: e.target.value, borrowedLibraryId: ''})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm" placeholder="Naam vriend(in)..." />
                                                        </div>
                                                    </div>

                                                    {/* Extra velden voor Uitleen Datums in Edit weergave */}
                                                    {editBookData.borrowedLibraryId && (
                                                        <div className="flex gap-4 border-t border-blue-200/50 pt-4 mt-2">
                                                            <div className="flex-1">
                                                                <label className="block text-[10px] uppercase tracking-wider font-bold text-blue-800 mb-1">Uitleendatum</label>
                                                                <input type="date" value={editBookData.borrowedStartDate || ''} onChange={e => setEditBookData({...editBookData, borrowedStartDate: e.target.value})} className="w-full border border-blue-300 rounded-lg px-3 py-2 bg-white outline-none text-sm font-bold text-stone-700" />
                                                            </div>
                                                            <div className="flex-1">
                                                                <label className="block text-[10px] uppercase tracking-wider font-bold text-red-600 mb-1">Binnenbrengen op</label>
                                                                <input type="date" value={editBookData.borrowedDueDate || ''} onChange={e => setEditBookData({...editBookData, borrowedDueDate: e.target.value})} className="w-full border border-red-300 rounded-lg px-3 py-2 bg-red-50 outline-none text-sm font-bold text-stone-700" />
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        <button type="submit" className="w-full bg-amber-500 text-white font-bold py-2 rounded-xl flex items-center justify-center gap-2 shadow-md"><Save size={18}/> Wijzigingen Opslaan</button>
                                    </form>
                                ) : (
                                    <>
                                        {/* TAB: LEESSESSIE */}
                                        {bookModalTab === 'leessessie' && (
                                            <ReadingTimer 
                                                book={selectedBook} 
                                                onSave={async (endPage, timeInSeconds) => {
                                                    const newPages = parseInt(endPage);
                                                    if (isNaN(newPages) || newPages < 0) { showToast('Vul een geldig getal in.', 'error'); return; }
                                                    const ownerUid = selectedBook._ownerUid || user.uid;
                                                    const orig = books.find(b => b.id === selectedBook.id) || selectedBook;
                                                    const fields = progressFields(orig, newPages);
                                                    await updateDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'books', selectedBook.id), fields);
                                                    syncClubProgress(orig, newPages);
                                                    const origPages = parseInt(orig.pagesRead) || 0;
                                                    const sessionMins = Math.round(timeInSeconds / 60);
                                                    if (newPages > origPages || sessionMins > 0) {
                                                        const todayStr = getTodayString();
                                                        await setDoc(doc(db, 'artifacts', appId, 'users', ownerUid, 'readingLog', `${todayStr}_${selectedBook.id}`), {
                                                            date: todayStr, bookId: selectedBook.id, title: selectedBook.title, cover: coverForLog(selectedBook.cover), pages: newPages,
                                                            ...(sessionMins > 0 ? { minutes: increment(sessionMins) } : {})
                                                        }, { merge: true });
                                                        if (newPages > origPages) logActivity('read_pages', { title: selectedBook.title, pagesRead: newPages });
                                                    }
                                                    setSelectedBook({...selectedBook, ...fields});
                                                    setBookModalTab('overzicht');
                                                    const mins = Math.round(timeInSeconds / 60);
                                                    showToast(fields.finishedAt ? 'Gefeliciteerd, boek uitgelezen! 🎉' : `Sessie opgeslagen (${mins} min, ${Math.max(0, newPages - origPages)} ${selectedBook.format === 'audio' ? 'min.' : "pagina's"}).`);
                                                }} 
                                            />
                                        )}

                                        {/* TAB: OVERZICHT */}
                                        {bookModalTab === 'overzicht' && (
                                            <div className="mt-auto space-y-4 flex-1 flex flex-col">
                                                {selectedBook.lentTo && (
                                                    <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-center justify-between shadow-sm">
                                                        <div className="flex items-center gap-3">
                                                            <div className="bg-blue-500 p-2 rounded-full text-white"><UserCheck size={20}/></div>
                                                            <div><p className="text-sm font-bold text-blue-900">Uitgeleend aan {selectedBook.lentTo}</p><p className="text-xs text-blue-700">Sinds {selectedBook.lentDate}</p></div>
                                                        </div>
                                                        <button onClick={() => setBookModalTab('uitleen')} className="text-xs bg-white text-blue-600 px-3 py-1.5 rounded-lg font-bold shadow-sm border border-blue-100">Beheer</button>
                                                    </div>
                                                )}

                                                {/* Bibliotheekboek: terugbrengdatum + agenda */}
                                                {selectedBook.isBorrowed && selectedBook.borrowedDueDate && (() => {
                                                    const days = Math.round((new Date(selectedBook.borrowedDueDate + 'T12:00:00') - new Date(getTodayString() + 'T12:00:00')) / DAY_MS);
                                                    const late = days < 0;
                                                    return (
                                                        <div className={`rounded-2xl p-4 flex items-center justify-between gap-3 border ${late ? 'bg-red-50 border-red-200' : days <= 3 ? 'bg-orange-50 border-orange-200' : 'bg-stone-50 border-stone-200'}`}>
                                                            <div>
                                                                <p className={`text-sm font-bold ${late ? 'text-red-700' : 'text-stone-800'}`}>{late ? `${-days} dag(en) te laat` : days === 0 ? 'Vandaag terugbrengen' : days === 1 ? 'Morgen terugbrengen' : `Terugbrengen over ${days} dagen`}</p>
                                                                <p className="text-xs text-stone-500">{new Date(selectedBook.borrowedDueDate + 'T12:00:00').toLocaleDateString('nl-BE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                                                            </div>
                                                            <button onClick={() => handleDueDateToCalendar(selectedBook)} className="text-xs bg-white border border-stone-200 text-stone-700 px-3 py-2 rounded-lg font-bold flex items-center gap-1.5 flex-shrink-0"><CalendarPlus size={14}/> Zet in agenda</button>
                                                        </div>
                                                    );
                                                })()}

                                                {/* Gestopt */}
                                                {isStopped(selectedBook) && (
                                                    <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4">
                                                        <p className="font-bold text-stone-800 flex items-center gap-2"><CircleSlash size={16} className="text-stone-500"/> Gestopt met lezen{selectedBook.pagesRead ? ` op ${selectedBook.format === 'audio' ? 'min.' : 'p.'} ${selectedBook.pagesRead}` : ''}</p>
                                                        {selectedBook.stoppedReason && <p className="text-sm text-stone-600 mt-1">"{selectedBook.stoppedReason}"</p>}
                                                        {selectedBook.stoppedAt && <p className="text-xs text-stone-500 mt-1">Sinds {new Date(selectedBook.stoppedAt).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' })}</p>}
                                                        <button onClick={handleResumeReading} className="mt-3 text-sm bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl font-bold flex items-center gap-1.5"><Play size={14} fill="currentColor"/> Toch verder lezen</button>
                                                    </div>
                                                )}

                                                {/* Wanneer ben ik klaar? */}
                                                {(() => {
                                                    const est = estimateFinish(selectedBook, selectedBook._ownerUid ? impLogs : myLogs);
                                                    if (!est) return null;
                                                    const unit = selectedBook.format === 'audio' ? 'min.' : "pagina's";
                                                    return (
                                                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-3">
                                                            <div className="bg-amber-500 text-white p-2 rounded-full flex-shrink-0"><Hourglass size={18}/></div>
                                                            <div>
                                                                <p className="font-bold text-amber-900">Je hebt dit boek uit rond {formatShortDate(est.date)}</p>
                                                                <p className="text-xs text-amber-800">Aan je tempo van ongeveer {Math.max(1, Math.round(est.perDay))} {unit} per dag, nog {est.daysLeft} dag{est.daysLeft === 1 ? '' : 'en'}.</p>
                                                            </div>
                                                        </div>
                                                    );
                                                })()}

                                                {(() => {
                                                    const mins = (selectedBook._ownerUid ? impLogs : myLogs).filter(l => l.bookId === selectedBook.id).reduce((n, l) => n + (l.minutes || 0), 0);
                                                    return mins > 0 ? <p className="text-sm text-stone-500 flex items-center gap-1.5"><Clock size={14}/> Je las al {formatMinutes(mins)} in dit boek.</p> : null;
                                                })()}

                                                {!isBookFinished(selectedBook) && (selectedBook.shelfId === 'wishlist' || (parseInt(selectedBook.pagesRead) || 0) === 0) && <FindBookLinks book={selectedBook} />}

                                                {!selectedBook._ownerUid && !isBookFinished(selectedBook) && (() => {
                                                    const club = clubs.find(c => c.bookIds && c.bookIds[user.uid] === selectedBook.id);
                                                    return club ? (
                                                        <button onClick={() => { setSelectedBook(null); setActiveClubId(club.id); switchTab('leesclubs'); }} className="self-start text-sm font-bold text-amber-600 hover:text-amber-700 flex items-center gap-1.5"><Users size={15}/> Naar je leesclub ({(club.members || []).length} lezers)</button>
                                                    ) : (
                                                        <button onClick={() => { setClubInvite({ book: selectedBook }); setInviteSelection([]); }} className="self-start text-sm font-bold text-stone-600 hover:text-stone-900 flex items-center gap-1.5"><Users size={15}/> Samen lezen met vrienden</button>
                                                    );
                                                })()}

                                                {/* Reacties van vrienden op dit boek */}
                                                {!selectedBook._ownerUid && reactions.some(r => r.bookId === selectedBook.id && r.toUid === user.uid) && (
                                                    <div className="bg-white border border-stone-200 rounded-2xl p-4">
                                                        <p className="font-bold text-stone-800 mb-2 flex items-center gap-2"><MessageCircle size={16} className="text-amber-500"/> Reacties van vrienden</p>
                                                        <div className="space-y-1.5">
                                                            {reactions.filter(r => r.bookId === selectedBook.id && r.toUid === user.uid).slice(0, 8).map(r => (
                                                                <p key={r.id} className="text-sm text-stone-700"><span className="font-bold">{r.fromName}</span> {r.text ? <>{r.emoji ? r.emoji + ' ' : ''}{r.text}</> : r.emoji}</p>
                                                            ))}
                                                        </div>
                                                    </div>
                                                )}

                                                {isBookFinished(selectedBook) && (
                                                    <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200">
                                                        {timesRead(selectedBook) > 1 && <p className="text-xs font-bold text-amber-800 mb-2 flex items-center gap-1"><RotateCcw size={12}/> {timesRead(selectedBook)} keer gelezen{selectedBook.reads && selectedBook.reads.length ? ` (eerder: ${selectedBook.reads.map(r => new Date(r.finishedAt).getFullYear()).join(', ')})` : ''}</p>}
                                                        <h4 className="font-bold text-amber-900 mb-2 flex items-center gap-2"><Star size={16}/> Jouw Beoordeling</h4>
                                                        <div className="flex gap-1 mb-3">
                                                            {[1,2,3,4,5].map(star => (
                                                                <Star key={star} onClick={() => setSelectedBook({...selectedBook, rating: star})} className={`cursor-pointer transition-transform hover:scale-110 ${selectedBook.rating >= star ? 'text-amber-500 fill-amber-500' : 'text-stone-300'}`} size={28}/>
                                                            ))}
                                                        </div>
                                                        <textarea value={selectedBook.review || ''} onChange={e => setSelectedBook({...selectedBook, review: e.target.value})} placeholder="Wat vond je van dit boek? (Optioneel)" className="w-full bg-white border border-amber-200 rounded-xl p-3 text-sm resize-none h-20 outline-none focus:border-amber-400"></textarea>
                                                        <div className="flex flex-wrap gap-2 mt-2">
                                                            <button onClick={handleUpdateReview} className="text-xs font-bold bg-amber-200 text-amber-800 px-3 py-1.5 rounded-lg hover:bg-amber-300 transition-colors">Beoordeling Opslaan</button>
                                                            <button onClick={() => requestConfirm(`"${selectedBook.title}" opnieuw lezen? Je huidige leesbeurt en beoordeling worden bewaard in je geschiedenis.`, handleReread)} className="text-xs font-bold bg-white border border-amber-200 text-amber-800 px-3 py-1.5 rounded-lg flex items-center gap-1"><RotateCcw size={12}/> Opnieuw lezen</button>
                                                        </div>
                                                    </div>
                                                )}

                                                {!isBookFinished(selectedBook) && !isStopped(selectedBook) && selectedBook.shelfId !== 'wishlist' && (parseInt(selectedBook.pagesRead) || 0) > 0 && (
                                                    stopFormOpen ? (
                                                        <form onSubmit={handleStopReading} className="bg-stone-50 border border-stone-200 rounded-2xl p-4 space-y-2">
                                                            <label className="block text-sm font-bold text-stone-700" htmlFor="stop-reason">Waarom stop je? (optioneel)</label>
                                                            <input id="stop-reason" value={stopReason} onChange={e => setStopReason(e.target.value)} placeholder="Bv. kon me niet boeien" className="w-full border border-stone-200 rounded-xl px-3 py-2 bg-white outline-none text-sm" />
                                                            <div className="flex gap-2 justify-end">
                                                                <button type="button" onClick={() => setStopFormOpen(false)} className="text-sm font-bold text-stone-600 px-3 py-2 rounded-lg hover:bg-stone-100">Annuleren</button>
                                                                <button type="submit" className="text-sm font-bold bg-stone-800 text-white px-4 py-2 rounded-lg">Gestopt met lezen</button>
                                                            </div>
                                                        </form>
                                                    ) : (
                                                        <button onClick={() => setStopFormOpen(true)} className="self-start text-xs font-bold text-stone-500 hover:text-stone-800 flex items-center gap-1.5"><CircleSlash size={13}/> Ik stop met dit boek</button>
                                                    )
                                                )}

                                                <form onSubmit={handleUpdateProgress} className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm mt-auto">
                                                    <label className="block text-sm font-bold text-stone-700 mb-3">{selectedBook.format === 'audio' ? 'Luistervoortgang updaten' : 'Leesvoortgang updaten'}</label>
                                                    <div className="flex items-center gap-4 mb-4">
                                                        <input type="number" min="0" max={selectedBook.totalPages || 9999} required value={selectedBook.pagesRead} onChange={e => setSelectedBook({...selectedBook, pagesRead: e.target.value})} className="w-24 text-2xl font-black border-2 rounded-xl px-3 py-2 outline-none text-center bg-stone-50 focus:bg-white" />
                                                        <span className="text-stone-500 font-bold">van {selectedBook.totalPages || '?'} {selectedBook.format === 'audio' ? 'min.' : 'pag.'}</span>
                                                    </div>
                                                    <label className="flex items-center gap-2 text-sm text-stone-500 mb-4">
                                                        <Clock size={14}/> Vandaag gelezen
                                                        <input type="number" min="0" max="1440" inputMode="numeric" value={progressMinutes} onChange={e => setProgressMinutes(e.target.value)} placeholder="0" className="w-16 text-center border border-stone-200 rounded-lg px-2 py-1 bg-stone-50 outline-none text-sm font-bold" aria-label="Minuten gelezen vandaag (optioneel)" />
                                                        min. <span className="text-xs text-stone-400">(optioneel)</span>
                                                    </label>
                                                    <div className="flex justify-between items-center gap-3 pt-4 border-t border-stone-100">
                                                        <button type="button" onClick={handleDeleteBook} className="text-red-500 p-3 rounded-xl hover:bg-red-50"><Trash2 size={24} /></button>
                                                        <button type="submit" className="flex-1 bg-stone-900 hover:bg-stone-800 text-white font-black py-3 rounded-xl shadow-lg transition-colors">Voortgang Opslaan</button>
                                                    </div>
                                                </form>
                                            </div>
                                        )}

                                        {/* TAB: NOTITIES & QUOTES */}
                                        {bookModalTab === 'notities' && (
                                            <div className="flex-1 flex flex-col">
                                                <form onSubmit={handleAddNote} className="mb-6 bg-white p-4 rounded-2xl border border-stone-200 shadow-sm flex-shrink-0">
                                                    <div className="flex gap-2 mb-3">
                                                        <button type="button" onClick={() => setNewNote({...newNote, type: 'quote'})} className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${newNote.type === 'quote' ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 text-stone-500 border-stone-200'}`}><Quote size={14}/> Quote</button>
                                                        <button type="button" onClick={() => setNewNote({...newNote, type: 'note'})} className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${newNote.type === 'note' ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 text-stone-500 border-stone-200'}`}><FileText size={14}/> Notitie</button>
                                                    </div>
                                                    <textarea required value={newNote.text} onChange={e => setNewNote({...newNote, text: e.target.value})} placeholder={newNote.type === 'quote' ? "Typ een mooie zin uit het boek..." : "Wat zijn je gedachten hierbij?"} className="w-full bg-stone-50 border border-stone-200 rounded-xl p-3 text-sm resize-none h-20 outline-none focus:border-amber-400 focus:bg-white mb-2"></textarea>
                                                    {ocrState.busy && (
                                                        <div className="mb-3" role="status">
                                                            <p className="text-xs font-bold text-stone-500 mb-1">{ocrState.label}</p>
                                                            <div className="w-full bg-stone-200 rounded-full h-1.5"><div className="h-full bg-amber-500 rounded-full transition-all" style={{ width: `${Math.round(ocrState.progress * 100)}%` }}></div></div>
                                                        </div>
                                                    )}
                                                    {ocrState.done && !ocrState.busy && <p className="text-xs text-stone-500 mb-3">Tekst herkend. Hou alleen de zin over die je wilt bewaren en verbeter eventuele foutjes.</p>}
                                                    <div className="flex justify-between items-center gap-2">
                                                        <input ref={ocrInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleOcrPhoto} />
                                                        <button type="button" onClick={() => ocrInputRef.current && ocrInputRef.current.click()} disabled={ocrState.busy} className="text-xs font-bold bg-stone-100 border border-stone-200 text-stone-700 px-3 py-2 rounded-xl flex items-center gap-1.5 disabled:opacity-50"><Camera size={14}/> Foto van pagina</button>
                                                        <button type="submit" disabled={!newNote.text} className="bg-amber-500 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1 disabled:opacity-50"><Send size={14}/> Toevoegen</button>
                                                    </div>
                                                </form>

                                                <div className="space-y-3 overflow-y-auto flex-1 hide-scrollbar">
                                                    {(!selectedBook.notes || selectedBook.notes.length === 0) ? (
                                                        <div className="text-center p-6 text-stone-400 font-medium">Je hebt nog geen notities of quotes toegevoegd aan dit boek.</div>
                                                    ) : (
                                                        [...selectedBook.notes].sort((a,b) => new Date(b.date) - new Date(a.date)).map(note => (
                                                            <div key={note.id} className={`p-4 rounded-2xl relative group border ${note.type === 'quote' ? 'bg-amber-50/50 border-amber-100' : 'bg-white border-stone-200 shadow-sm'}`}>
                                                                <button onClick={() => handleDeleteNote(note.id)} className="absolute top-2 right-2 text-stone-300 hover:text-red-500 p-1 bg-white rounded-md shadow-sm opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={14}/></button>
                                                                {note.type === 'quote' ? (
                                                                    <>
                                                                        <div className="flex gap-2"><Quote size={18} className="text-amber-400 flex-shrink-0 mt-0.5"/><p className="text-sm font-medium text-stone-800 italic leading-relaxed">"{note.text}"</p></div>
                                                                        <button onClick={() => setQuoteCard({text: note.text, author: selectedBook.author, title: selectedBook.title, cover: selectedBook.cover})} className="mt-3 ml-6 bg-stone-900 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1 hover:bg-amber-500 transition-colors"><Camera size={12}/> Mooie Quote-kaart maken</button>
                                                                    </>
                                                                ) : (
                                                                    <div className="flex gap-2"><FileText size={16} className="text-stone-400 flex-shrink-0 mt-0.5"/><p className="text-sm text-stone-700 leading-relaxed">{note.text}</p></div>
                                                                )}
                                                                <p className="text-[10px] text-stone-400 mt-2 ml-6 text-right font-medium">{new Date(note.date).toLocaleDateString('nl-NL')} - {new Date(note.date).toLocaleTimeString('nl-NL', {hour:'2-digit', minute:'2-digit'})}</p>
                                                            </div>
                                                        ))
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        {/* TAB: UITLEEN BEHEER */}
                                        {bookModalTab === 'uitleen' && (
                                            <div className="flex-1 flex flex-col">
                                                {selectedBook.lentTo ? (
                                                    <div className="bg-blue-50 border-2 border-blue-200 rounded-3xl p-6 text-center flex flex-col items-center justify-center h-full">
                                                        <div className="w-20 h-20 bg-blue-100 text-blue-500 rounded-full flex items-center justify-center mb-4 shadow-inner"><UserCheck size={40}/></div>
                                                        <h4 className="text-2xl font-black text-blue-900 mb-1">Uitgeleend</h4>
                                                        <p className="text-blue-700 mb-6 font-medium">Dit boek is in het bezit van <strong className="font-black">{selectedBook.lentTo}</strong> sinds {selectedBook.lentDate}.</p>
                                                        <button onClick={handleReturnBook} className="bg-white text-blue-600 border-2 border-blue-200 hover:bg-blue-600 hover:text-white hover:border-blue-600 transition-all font-bold py-3 px-6 rounded-xl flex items-center gap-2 shadow-sm"><UserMinus size={18}/> Boek is teruggebracht</button>
                                                    </div>
                                                ) : (
                                                    <div className="bg-white p-6 rounded-3xl border border-stone-200 shadow-sm h-full flex flex-col">
                                                        <div className="mb-6">
                                                            <h4 className="text-xl font-black text-stone-800 mb-2 flex items-center gap-2"><Share2 className="text-blue-500"/> Leen dit boek uit</h4>
                                                            <p className="text-sm text-stone-500">Houd bij aan welke vriend(in) je dit fysieke boek hebt meegegeven.</p>
                                                        </div>
                                                        <form onSubmit={handleLendBook} className="space-y-4">
                                                            <div>
                                                                <label className="block text-xs font-bold text-stone-700 mb-1">Naam van persoon</label>
                                                                <input type="text" required value={lendData.name} onChange={e => setLendData({...lendData, name: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 outline-none focus:bg-white focus:border-blue-400 font-bold" placeholder="Bijv. Sarah" />
                                                            </div>
                                                            <div>
                                                                <label className="block text-xs font-bold text-stone-700 mb-1">Datum uitgeleend</label>
                                                                <input type="date" required value={lendData.date} onChange={e => setLendData({...lendData, date: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 outline-none focus:bg-white focus:border-blue-400 font-bold text-stone-700" />
                                                            </div>
                                                            <button type="submit" disabled={!lendData.name} className="w-full mt-4 bg-blue-500 text-white font-black py-3 px-4 rounded-xl shadow-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex justify-center items-center gap-2">Uitlenen Bevestigen</button>
                                                        </form>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal voor Kopiëren vanuit Ontdekken */}
            {copyBookData.isOpen && copyBookData.book && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
                        <div className="p-6 bg-stone-50 border-b border-stone-100">
                            <h3 className="text-xl font-black flex items-center gap-2"><Copy size={20} className="text-amber-500"/> Boek Kopiëren</h3>
                            <p className="text-sm text-stone-500 mt-1">Voeg "{copyBookData.book.title}" toe aan je eigen bibliotheek.</p>
                        </div>
                        <form onSubmit={handleCopyBookConfirm} className="p-6">
                            <div className="flex gap-4 items-center mb-6">
                                {copyBookData.book.cover ? <img src={copyBookData.book.cover} className="w-16 h-24 object-cover rounded shadow-md" /> : <div className="w-16 h-24 bg-stone-200 flex items-center justify-center rounded shadow-md"><Book className="text-stone-400"/></div>}
                                <div>
                                    <p className="font-bold text-stone-800">{copyBookData.book.title}</p>
                                    <p className="text-sm text-stone-500">{copyBookData.book.author}</p>
                                </div>
                            </div>
                            <div className="mb-6">
                                <label className="block text-sm font-bold text-stone-700 mb-2">In welk van JOUW schappen wil je dit zetten?</label>
                                <select required value={copyBookData.targetShelfId} onChange={e => setCopyBookData({...copyBookData, targetShelfId: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 outline-none focus:bg-white focus:border-amber-500">
                                    <option value="" disabled>Selecteer een schap...</option>
                                    <option value="wishlist" className="text-amber-600">⭐ Wensenlijst</option>
                                    <optgroup label="Mijn Schappen">
                                        {[...myShelves].sort((a,b)=>(a.order||0)-(b.order||0)).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </optgroup>
                                </select>
                            </div>
                            <div className="flex justify-end gap-3">
                                <button type="button" onClick={() => setCopyBookData({ isOpen: false, book: null, targetShelfId: '' })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Annuleren</button>
                                <button type="submit" disabled={!copyBookData.targetShelfId} className="px-8 py-3 bg-amber-500 text-white font-bold rounded-xl shadow-lg hover:bg-amber-600 disabled:opacity-50">Kopieer Boek</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Admin PUSH Modal (Boeken, Schappen, Bibliotheken) */}
            {adminPushData.isOpen && adminPushData.item && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col">
                        <div className="p-6 bg-stone-50 border-b border-stone-100">
                            <h3 className="text-xl font-black flex items-center gap-2">
                                <SendToBack size={20} className="text-amber-500"/> 
                                {adminPushData.type === 'book' && 'Push Boek naar Gebruiker'}
                                {adminPushData.type === 'shelf' && 'Push Schap naar Gebruiker'}
                                {adminPushData.type === 'library' && 'Push Bibliotheek naar Gebruiker'}
                            </h3>
                            <p className="text-sm text-stone-500 mt-1">
                                {adminPushData.type === 'book' && `Kopieer "${adminPushData.item.title}" direct in het schap van iemand anders.`}
                                {adminPushData.type === 'shelf' && `Kopieer schap "${adminPushData.item.name}" direct naar iemand anders.`}
                                {adminPushData.type === 'library' && `Kopieer bibliotheek "${adminPushData.item.name}" direct naar iemand anders.`}
                            </p>
                        </div>
                        <form onSubmit={handleAdminPushConfirm} className="p-6">
                            <div className="mb-4">
                                <label className="block text-sm font-bold text-stone-700 mb-2">Kies de Ontvanger</label>
                                <select required value={adminPushData.targetUid} onChange={e => setAdminPushData({...adminPushData, targetUid: e.target.value, targetShelfId: ''})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 outline-none focus:bg-white focus:border-amber-500">
                                    <option value="" disabled>Selecteer gebruiker...</option>
                                    {allUsers.filter(u => u.uid !== user.uid).map(u => (
                                        <option key={u.uid} value={u.uid}>{u.name} ({u.email})</option>
                                    ))}
                                </select>
                            </div>
                            
                            {adminPushData.type === 'book' && (
                                <div className="mb-6">
                                    <label className="block text-sm font-bold text-stone-700 mb-2">Kies hun Schap</label>
                                    <select required disabled={!adminPushData.targetUid} value={adminPushData.targetShelfId} onChange={e => setAdminPushData({...adminPushData, targetShelfId: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 outline-none focus:bg-white focus:border-amber-500 disabled:opacity-50">
                                        <option value="" disabled>{adminPushData.targetUid ? 'Selecteer een schap...' : 'Kies eerst een gebruiker'}</option>
                                        {adminPushShelves.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                </div>
                            )}

                            {adminPushData.type === 'shelf' && (
                                <div className="mb-6 bg-blue-50/50 p-4 rounded-xl border border-blue-100">
                                    <label className="flex items-center gap-2 text-sm font-bold text-blue-900 cursor-pointer">
                                        <input type="checkbox" checked={adminPushData.includeBooks} onChange={e => setAdminPushData({...adminPushData, includeBooks: e.target.checked})} className="w-5 h-5 accent-blue-600 cursor-pointer" />
                                        Kopieer ook alle boeken in dit schap mee
                                    </label>
                                    <p className="text-xs text-blue-700 mt-2 ml-7">Als je dit uitvinkt, wordt alleen een leeg schap (met de naam, beschrijving en kleur) gepusht.</p>
                                </div>
                            )}
                            
                            <div className="flex justify-end gap-3 mt-6">
                                <button type="button" onClick={() => setAdminPushData({ isOpen: false, type: 'book', item: null, targetUid: '', targetShelfId: '', includeBooks: true })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Annuleren</button>
                                <button type="submit" disabled={!adminPushData.targetUid || (adminPushData.type === 'book' && !adminPushData.targetShelfId)} className="px-8 py-3 bg-amber-500 text-white font-bold rounded-xl shadow-lg hover:bg-amber-600 disabled:opacity-50">Push</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Retroactive Calendar Log Modal */}
            {calendarLogData.isOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 bg-stone-50 border-b border-stone-100 flex-shrink-0">
                            <h3 className="text-xl font-black flex items-center gap-2"><CalendarDays size={20} className="text-amber-500"/> Kalender Logboek</h3>
                            <p className="text-sm text-stone-500 mt-1">Datum: {calendarLogData.dateStr}</p>
                        </div>
                        
                        <div className="p-6 overflow-y-auto hide-scrollbar">
                            {(() => {
                                const dayLogs = readingLogs.filter(l => l.date === calendarLogData.dateStr);
                                if (dayLogs.length > 0) {
                                    return (
                                        <div className="mb-6 pb-6 border-b border-stone-100">
                                            <label className="block text-sm font-bold text-stone-700 mb-3">Gelezen op deze dag:</label>
                                            <div className="space-y-2">
                                                {dayLogs.map(log => (
                                                    <div key={log.id} className="flex justify-between items-center bg-stone-50 p-2 pr-3 rounded-xl border border-stone-200">
                                                        <div className="flex items-center gap-3 overflow-hidden">
                                                            {logCover(log) ? <img src={logCover(log)} className="w-8 h-10 object-cover rounded shadow-sm flex-shrink-0" /> : <div className="w-8 h-10 bg-white border border-stone-200 flex items-center justify-center rounded shadow-sm flex-shrink-0"><Book size={12} className="text-stone-300"/></div>}
                                                            <div>
                                                                <span className="font-bold text-sm text-stone-700 truncate block">{log.title}</span>
                                                                {log._owner && <span className="text-[10px] text-purple-600 font-bold">Van {log._owner}</span>}
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <button type="button" onClick={() => setCalendarLogData({...calendarLogData, bookId: log.bookId || '', pagesRead: books.find(b => b.id === log.bookId)?.pagesRead || ''})} className="p-2 text-stone-500 hover:bg-stone-200 bg-white rounded-lg border border-stone-200 transition-colors shadow-sm flex-shrink-0"><Edit3 size={16}/></button>
                                                            <button type="button" onClick={() => handleDeleteLog(log.id, log._ownerUid)} className="p-2 text-red-500 hover:bg-red-100 bg-white rounded-lg border border-red-100 transition-colors shadow-sm flex-shrink-0"><Trash2 size={16}/></button>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                }
                                return null;
                            })()}

                            <form onSubmit={handleRetroactiveLog}>
                                {books.length === 0 ? <p className="text-red-500 font-bold mb-4">Je hebt nog geen boeken in je bibliotheek.</p> : (
                                    <div className="mb-6">
                                        <label className="block text-sm font-bold text-stone-700 mb-2">Boek toevoegen of voortgang wijzigen:</label>
                                        <select required value={calendarLogData.bookId} onChange={e => {
                                            const selectedId = e.target.value;
                                            const book = books.find(b => b.id === selectedId);
                                            setCalendarLogData({...calendarLogData, bookId: selectedId, pagesRead: book ? book.pagesRead : ''});
                                        }} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 outline-none focus:bg-white focus:border-amber-500">
                                            <option value="" disabled>Selecteer een boek...</option>
                                            <optgroup label="Mijn Boeken">
                                                {myBooks.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
                                            </optgroup>
                                            {impBooks.length > 0 && (
                                                <optgroup label={`Boeken van ${impersonatedUser.name}`}>
                                                    {impBooks.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
                                                </optgroup>
                                            )}
                                        </select>
                                    </div>
                                )}

                                {calendarLogData.bookId && (
                                    <div className="mb-6 animate-fade-in">
                                        <label className="block text-sm font-bold text-stone-700 mb-2">Tot welke pagina (of minuut) was je op deze dag?</label>
                                        <div className="flex items-center gap-3">
                                            <input type="number" required value={calendarLogData.pagesRead} onChange={e => setCalendarLogData({...calendarLogData, pagesRead: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 outline-none focus:bg-white focus:border-amber-500 text-xl" />
                                            <span className="text-stone-500 font-bold whitespace-nowrap">van {books.find(b => b.id === calendarLogData.bookId)?.totalPages || '?'}</span>
                                        </div>
                                        <p className="text-xs text-stone-500 mt-2">Dit past direct de huidige leesvoortgang aan in je bibliotheek!</p>
                                    </div>
                                )}

                                <div className="flex justify-end gap-3 pt-2">
                                    <button type="button" onClick={() => setCalendarLogData({ isOpen: false, dateStr: '', bookId: '', pagesRead: '' })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Sluiten</button>
                                    <button type="submit" disabled={books.length === 0 || !calendarLogData.bookId} className="px-8 py-3 bg-amber-500 text-white font-bold rounded-xl shadow-lg hover:bg-amber-600 disabled:opacity-50">Log Opslaan</button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}

            {/* Add Library Modal */}
            {isLibraryModalOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[90] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 bg-stone-50 flex-shrink-0"><h3 className="text-2xl font-black">Nieuwe Bibliotheek</h3></div>
                        <form onSubmit={handleAddLibrary} className="p-6 overflow-y-auto hide-scrollbar">
                            <label className="block text-sm font-bold text-stone-700 mb-1">Naam van Bieb / Locatie</label>
                            <input type="text" required value={newLibrary.name} onChange={e => setNewLibrary({...newLibrary, name: e.target.value})} className="w-full border-2 rounded-xl px-4 py-3 mb-4 font-bold bg-stone-50" placeholder="Bijv. Bieb Bekkevoort" />
                            <label className="block text-sm font-bold text-stone-700 mb-2">Kleur voor label op boeken</label>
                            <div className="flex flex-wrap gap-2 mb-6 max-h-40 overflow-y-auto hide-scrollbar p-1">
                                {SHELF_COLORS.map(c => (
                                    <button type="button" key={c} onClick={() => setNewLibrary({...newLibrary, color: c})} className={`w-8 h-8 rounded-full ${c} border-2 transition-transform ${newLibrary.color === c ? 'border-stone-900 scale-125 shadow-md' : 'border-stone-200 hover:scale-110 hover:border-stone-300'}`}></button>
                                ))}
                            </div>
                            <div className="flex justify-end gap-3 mt-auto">
                                <button type="button" onClick={() => setIsLibraryModalOpen(false)} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Annuleren</button>
                                <button type="submit" className="px-8 py-3 bg-stone-900 text-white font-bold rounded-xl shadow-lg">Aanmaken</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Edit Library Modal */}
            {editLibraryData.isOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 bg-stone-50 border-b border-stone-100 flex-shrink-0"><h3 className="text-2xl font-black">Bibliotheek Bewerken</h3></div>
                        <form onSubmit={handleUpdateLibrary} className="p-6 overflow-y-auto hide-scrollbar">
                            <label className="block text-sm font-bold text-stone-700 mb-1">Naam van Bieb / Locatie</label>
                            <input type="text" required value={editLibraryData.name} onChange={e => setEditLibraryData({...editLibraryData, name: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 mb-4 font-bold bg-stone-50" />
                            <label className="block text-sm font-bold text-stone-700 mb-2">Kleur voor label op boeken</label>
                            <div className="flex flex-wrap gap-2 mb-6 max-h-40 overflow-y-auto hide-scrollbar p-1">
                                {SHELF_COLORS.map(c => (
                                    <button type="button" key={c} onClick={() => setEditLibraryData({...editLibraryData, color: c})} className={`w-8 h-8 rounded-full ${c} border-2 transition-transform ${editLibraryData.color === c ? 'border-stone-900 scale-125 shadow-md' : 'border-stone-200 hover:scale-110 hover:border-stone-300'}`}></button>
                                ))}
                            </div>
                            <div className="flex justify-end gap-3 mt-auto"><button type="button" onClick={() => setEditLibraryData({ isOpen: false, id: '', name: '', color: 'bg-blue-500', _ownerUid: '' })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Annuleren</button><button type="submit" className="px-8 py-3 bg-stone-900 text-white font-bold rounded-xl shadow-lg">Opslaan</button></div>
                        </form>
                    </div>
                </div>
            )}

            {/* Share Shelf Modal (Push) */}
            {shareShelfData.isOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
                        <div className="p-6 bg-stone-50 border-b border-stone-100">
                            <h3 className="text-2xl font-black flex items-center gap-2"><Share2 size={24} className="text-amber-500"/> Schap Push / Delen</h3>
                            <p className="text-sm text-stone-500 mt-1">Kopieer "{shareShelfData.shelfName}" geforceerd naar een andere gebruiker.</p>
                        </div>
                        <form onSubmit={handleShareShelfSubmit} className="p-6">
                            <div className="mb-5">
                                <label className="block text-sm font-bold text-stone-700 mb-2">E-mailadres ontvanger</label>
                                <input type="email" required value={shareShelfData.email} onChange={e => setShareShelfData({...shareShelfData, email: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 focus:bg-white outline-none focus:border-amber-500" placeholder="bijv. naam@email.com" />
                            </div>
                            {shareShelfData.msg && <p className="text-red-500 font-bold mb-4 text-sm bg-red-50 p-3 rounded-lg border border-red-100">{shareShelfData.msg}</p>}
                            <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
                                <button type="button" onClick={() => setShareShelfData({ isOpen: false, shelfId: '', shelfName: '', email: '', loading: false, msg: '' })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl">Annuleren</button>
                                <button type="submit" disabled={shareShelfData.loading} className="px-8 py-3 bg-stone-900 text-white font-bold rounded-xl shadow-lg flex items-center gap-2 justify-center">
                                    {shareShelfData.loading ? 'Bezig...' : 'Deel Schap'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Add Shelf Modal (Compleet uitgeschreven) */}
            {isShelfModalOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[90] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 bg-stone-50 border-b border-stone-100 flex-shrink-0">
                            <h3 className="text-2xl font-black text-stone-800">Nieuw Schap</h3>
                        </div>
                        <form onSubmit={handleAddShelf} className="p-6 overflow-y-auto hide-scrollbar flex flex-col gap-4">
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Naam van het schap *</label>
                                <input type="text" required value={newShelf.name} onChange={e => setNewShelf({...newShelf, name: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors" placeholder="Bijv. Fantasy" />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Beschrijving (optioneel)</label>
                                <textarea value={newShelf.description} onChange={e => setNewShelf({...newShelf, description: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors resize-none h-20" placeholder="Korte omschrijving..."></textarea>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Tags (komma gescheiden)</label>
                                <input type="text" value={newShelf.tags} onChange={e => setNewShelf({...newShelf, tags: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors" placeholder="Spanning, Magie, Favorieten" />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-2">Kleur van het schap</label>
                                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1 hide-scrollbar">
                                    {SHELF_COLORS.map(c => (
                                        <button type="button" key={c} onClick={() => setNewShelf({...newShelf, color: c})} className={`w-8 h-8 rounded-full ${c} border-2 transition-transform ${newShelf.color === c ? 'border-stone-900 scale-125 shadow-md' : 'border-stone-200 hover:scale-110 hover:border-stone-300'}`}></button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex justify-end gap-3 mt-4">
                                <button type="button" onClick={() => setIsShelfModalOpen(false)} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl transition-colors">Annuleren</button>
                                <button type="submit" disabled={!newShelf.name} className="px-8 py-3 bg-amber-500 text-white font-bold rounded-xl shadow-lg hover:bg-amber-600 transition-colors disabled:opacity-50">Aanmaken</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Edit Shelf Modal (Compleet uitgeschreven) */}
            {editShelfData.isOpen && (
                <div className="fixed inset-0 bg-stone-900/70 flex items-center justify-center p-4 z-[100] backdrop-blur-sm">
                    <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="p-6 bg-stone-50 border-b border-stone-100 flex-shrink-0">
                            <h3 className="text-2xl font-black text-stone-800">Schap Bewerken</h3>
                        </div>
                        <form onSubmit={handleUpdateShelf} className="p-6 overflow-y-auto hide-scrollbar flex flex-col gap-4">
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Naam van het schap *</label>
                                <input type="text" required value={editShelfData.name} onChange={e => setEditShelfData({...editShelfData, name: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 font-bold bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors" />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Beschrijving (optioneel)</label>
                                <textarea value={editShelfData.description} onChange={e => setEditShelfData({...editShelfData, description: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors resize-none h-20"></textarea>
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-1">Tags (komma gescheiden)</label>
                                <input type="text" value={editShelfData.tags} onChange={e => setEditShelfData({...editShelfData, tags: e.target.value})} className="w-full border-2 border-stone-200 rounded-xl px-4 py-3 bg-stone-50 focus:bg-white focus:border-amber-400 outline-none transition-colors" />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-stone-700 mb-2">Kleur van het schap</label>
                                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1 hide-scrollbar">
                                    {SHELF_COLORS.map(c => (
                                        <button type="button" key={c} onClick={() => setEditShelfData({...editShelfData, color: c})} className={`w-8 h-8 rounded-full ${c} border-2 transition-transform ${editShelfData.color === c ? 'border-stone-900 scale-125 shadow-md' : 'border-stone-200 hover:scale-110 hover:border-stone-300'}`}></button>
                                    ))}
                                </div>
                            </div>
                            <div className="flex justify-end gap-3 mt-4">
                                <button type="button" onClick={() => setEditShelfData({ isOpen: false, id: '', name: '', description: '', color: 'bg-amber-500', tags: '', _ownerUid: '' })} className="px-5 py-3 text-stone-600 font-bold hover:bg-stone-100 rounded-xl transition-colors">Annuleren</button>
                                <button type="submit" disabled={!editShelfData.name} className="px-8 py-3 bg-stone-900 text-white font-bold rounded-xl shadow-lg hover:bg-stone-800 transition-colors">Opslaan</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Confirm Dialog Modal */}
            {confirmDialog.isOpen && (
                <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-[130] backdrop-blur-sm"><div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl p-6 text-center mx-4"><div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4"><AlertCircle className="text-red-500" size={32}/></div><h3 className="text-xl font-bold text-stone-800 mb-2">Weet je het zeker?</h3><p className="text-stone-500 font-medium mb-6">{confirmDialog.text}</p><div className="flex gap-3"><button onClick={() => setConfirmDialog({ isOpen: false, text: '', action: null })} className="flex-1 px-4 py-3 bg-stone-100 font-bold rounded-xl">Annuleren</button><button onClick={executeConfirm} className="flex-1 px-4 py-3 bg-red-500 text-white font-bold rounded-xl">Bevestigen</button></div></div></div>
            )}

            {/* Mooie Quote Generator Modal */}
            {quoteCard && (
                <div className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-[200] backdrop-blur-md" onClick={() => setQuoteCard(null)}>
                    <div className="bg-stone-900 rounded-3xl overflow-hidden max-w-md w-full relative shadow-2xl border border-stone-800" onClick={e => e.stopPropagation()}>
                        <div className="absolute inset-0 bg-cover bg-center opacity-30 blur-xl scale-110" style={{backgroundImage: `url("${quoteCard.cover || 'https://placehold.co/400x600/1c1917/a8a29e?text=Boek'}")`}}></div>
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent"></div>
                        
                        <div className="relative p-8 md:p-10 flex flex-col items-center text-center mt-6">
                            <Quote size={48} className="text-amber-400 mb-6 opacity-80 drop-shadow-md"/>
                            <p className="text-xl sm:text-2xl font-serif italic font-medium text-white mb-10 leading-relaxed drop-shadow-lg">"{quoteCard.text}"</p>
                            
                            <div className="flex items-center gap-4 bg-black/50 p-4 rounded-2xl backdrop-blur-md border border-white/10 w-full">
                                {quoteCard.cover ? <img src={quoteCard.cover} className="w-12 h-16 object-cover rounded shadow-lg border border-white/10" /> : <div className="w-12 h-16 bg-stone-800 rounded flex items-center justify-center border border-white/10"><Book className="text-stone-500"/></div>}
                                <div className="text-left flex-1 min-w-0">
                                    <p className="font-bold text-white text-sm truncate">{quoteCard.title}</p>
                                    <p className="text-stone-400 text-xs truncate">{quoteCard.author}</p>
                                </div>
                            </div>
                        </div>
                        <div className="relative flex bg-stone-900/80 border-t border-white/10 backdrop-blur-md">
                            <button onClick={() => setQuoteCard(null)} className="flex-1 py-4 text-stone-400 font-bold hover:text-white hover:bg-white/5 transition-colors">Sluiten</button>
                            <button className="flex-1 py-4 bg-amber-500 text-white font-bold flex items-center justify-center gap-2 hover:bg-amber-600 transition-colors" onClick={() => {
                                if (navigator.share) {
                                    navigator.share({ title: 'Quote uit ' + quoteCard.title, text: `"${quoteCard.text}" - ${quoteCard.author}` }).catch(console.error);
                                } else {
                                    showToast("Maak een screenshot van deze kaart om hem te delen!", "info");
                                }
                            }}><Share2 size={18}/> Delen</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Toasts / Notificaties UI */}
            {toast.show && (
                <div className="fixed bottom-24 md:bottom-8 inset-x-0 z-[200] flex justify-center px-4 pointer-events-none" role="status">
                    <div className={`animate-fade-in pointer-events-auto max-w-md px-5 py-3 rounded-2xl shadow-2xl text-sm font-bold flex items-center gap-2 text-white ${toast.type === 'success' ? 'bg-amber-600' : toast.type === 'error' ? 'bg-red-600' : 'bg-stone-800'}`}>
                        {toast.type === 'success' ? <CheckCircle2 size={18} className="flex-shrink-0"/> : toast.type === 'error' ? <AlertCircle size={18} className="flex-shrink-0"/> : <Info size={18} className="flex-shrink-0"/>}
                        {toast.message}
                    </div>
                </div>
            )}
        </div>
    );
}

// =====================================================================
//  NIEUW DESIGN: merkteken, boekenkast, badges, suggesties, jaaroverzicht
// =====================================================================

// Merkteken: amber → oranje tegel met bibliotheek-icoon (zoals het oorspronkelijke logo)
function BrandMark({ size = 32 }) {
    return (
        <div className="brand-tile rounded-xl flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }} aria-hidden="true">
            <Library className="text-white" size={Math.round(size * 0.58)} strokeWidth={2.2} />
        </div>
    );
}

// ---------- Lezersstatistieken (voor badges & jaaroverzicht) ----------
const isFinishedBook = (b) => b.totalPages > 0 && parseInt(b.pagesRead) >= parseInt(b.totalPages);

const computeReaderStats = (books, logs) => {
    const own = books.filter(b => b.shelfId !== 'wishlist');
    const finished = own.filter(isFinishedBook);
    const lastLog = logs.reduce((acc, l) => { if (!acc[l.bookId] || l.date > acc[l.bookId]) acc[l.bookId] = l.date; return acc; }, {});
    const finishedDate = (b) => b.finishedAt ? new Date(b.finishedAt) : (lastLog[b.id] ? new Date(lastLog[b.id] + 'T12:00:00') : (b.addedAt ? new Date(b.addedAt) : null));
    const dates = Array.from(new Set(logs.map(l => l.date))).sort();
    let longest = 0, run = 0, prev = null;
    dates.forEach(d => {
        const cur = new Date(d + 'T12:00:00');
        run = (prev && Math.round((cur - prev) / 86400000) === 1) ? run + 1 : 1;
        longest = Math.max(longest, run); prev = cur;
    });
    const months = {};
    finished.forEach(b => { const d = finishedDate(b); if (d) { const k = `${d.getFullYear()}-${d.getMonth()}`; months[k] = (months[k] || 0) + 1; } });
    const notes = own.reduce((acc, b) => acc.concat(b.notes || []), []);
    const rereads = own.reduce((n, b) => n + (b.reads ? b.reads.filter(r => r.finishedAt).length : 0), 0);
    return {
        owned: own.length,
        finished: finished.length + rereads,
        pages: finished.filter(b => b.format !== 'audio').reduce((s, b) => s + (parseInt(b.totalPages) || 0), 0),
        bigBook: finished.filter(b => b.format !== 'audio' && parseInt(b.totalPages) >= 500).length,
        authors: new Set(finished.map(b => (b.author || '').trim().toLowerCase()).filter(a => a && !a.startsWith('onbekend'))).size,
        longestStreak: longest,
        readingDays: dates.length,
        quotes: notes.filter(n => n.type === 'quote').length,
        reviews: own.filter(b => (b.review || '').trim().length > 0).length,
        formats: new Set(finished.map(b => b.format || 'fysiek')).size,
        seriesFinished: finished.filter(b => b.seriesName).length,
        scanned: own.filter(b => b.isbn).length,
        maxMonth: Math.max(0, ...Object.values(months)),
        lent: own.filter(b => b.lentTo).length,
        finishedDate,
        finishedList: finished,
    };
};

const BADGES = [
    { id: 'eerste', name: 'Eerste boek uit', desc: 'Lees je eerste boek helemaal uit.', icon: BookOpen, stat: 'finished', target: 1 },
    { id: 'boekenwurm', name: 'Boekenwurm', desc: 'Lees 10 boeken uit.', icon: Library, stat: 'finished', target: 10 },
    { id: 'bibliothecaris', name: 'Bibliothecaris', desc: 'Lees 50 boeken uit.', icon: Library, stat: 'finished', target: 50 },
    { id: 'eeuwig', name: 'Honderd verhalen', desc: 'Lees 100 boeken uit.', icon: Trophy, stat: 'finished', target: 100 },
    { id: 'week', name: 'Een week lang', desc: 'Lees 7 dagen op rij.', icon: Flame, stat: 'longestStreak', target: 7 },
    { id: 'maand', name: 'Een maand vol vuur', desc: 'Lees 30 dagen op rij.', icon: Flame, stat: 'longestStreak', target: 30 },
    { id: 'honderddagen', name: 'Onblusbaar', desc: 'Lees 100 dagen op rij.', icon: Flame, stat: 'longestStreak', target: 100 },
    { id: 'duizend', name: "Duizend bladzijden", desc: "Lees samen 1.000 pagina's uit.", icon: FileText, stat: 'pages', target: 1000 },
    { id: 'tienduizend', name: "Tienduizend bladzijden", desc: "Lees samen 10.000 pagina's uit.", icon: FileText, stat: 'pages', target: 10000 },
    { id: 'pil', name: 'Dikke pil', desc: "Lees een boek van 500+ pagina's uit.", icon: Book, stat: 'bigBook', target: 1 },
    { id: 'marathon', name: 'Leesmarathon', desc: 'Lees 5 boeken uit in één maand.', icon: CalendarDays, stat: 'maxMonth', target: 5 },
    { id: 'ontdekker', name: 'Ontdekkingsreiziger', desc: 'Lees boeken van 10 verschillende auteurs.', icon: Users, stat: 'authors', target: 10 },
    { id: 'citaten', name: 'Citatenverzamelaar', desc: 'Bewaar 10 quotes.', icon: Quote, stat: 'quotes', target: 10 },
    { id: 'recensent', name: 'Recensent', desc: 'Schrijf 5 reviews.', icon: Star, stat: 'reviews', target: 5 },
    { id: 'formaten', name: 'Alle formaten', desc: 'Lees een papieren boek, e-book én audioboek uit.', icon: Headphones, stat: 'formats', target: 3 },
    { id: 'reeks', name: 'Reeksjager', desc: 'Lees 5 boeken uit een reeks uit.', icon: Tag, stat: 'seriesFinished', target: 5 },
    { id: 'scanner', name: 'Scanmeester', desc: 'Voeg 25 boeken toe met een ISBN.', icon: ScanBarcode, stat: 'scanned', target: 25 },
    { id: 'verzamelaar', name: 'Verzamelaar', desc: 'Zet 100 boeken in je kast.', icon: Library, stat: 'owned', target: 100 },
    { id: 'gul', name: 'Gulle gever', desc: 'Leen een boek uit aan iemand.', icon: Share2, stat: 'lent', target: 1 },
];

// ---------- Gestopt & herlezen ----------
const isStopped = (b) => b && b.status === 'gestopt';
const timesRead = (b) => (b.reads ? b.reads.length : 0) + (isFinishedBook(b) ? 1 : 0);

// ---------- Wanneer ben je klaar? ----------
// Logboek-items bewaren sinds v13.1 ook de stand ('pages'). Daarmee berekenen we het tempo
// over de laatste 30 dagen; zonder die gegevens schatten we op basis van de eerste leesdag.
const DAY_MS = 86400000;
const estimateFinish = (book, logs) => {
    const total = parseInt(book.totalPages) || 0;
    const read = parseInt(book.pagesRead) || 0;
    if (!total || read <= 0 || read >= total || isStopped(book)) return null;
    const own = logs.filter(l => l.bookId === book.id).sort((a, b) => a.date.localeCompare(b.date));
    if (own.length === 0) return null;
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const recent = own.filter(l => typeof l.pages === 'number' && (today - new Date(l.date + 'T12:00:00')) / DAY_MS <= 30);
    let perDay = null;
    if (recent.length >= 2) {
        const first = recent[0], last = recent[recent.length - 1];
        const span = Math.max(1, Math.round((new Date(last.date + 'T12:00:00') - new Date(first.date + 'T12:00:00')) / DAY_MS));
        const delta = last.pages - first.pages;
        if (delta > 0) perDay = delta / span;
    }
    if (!perDay) {
        const since = Math.max(1, Math.round((today - new Date(own[0].date + 'T12:00:00')) / DAY_MS) + 1);
        perDay = read / since;
    }
    if (!perDay || perDay <= 0) return null;
    const daysLeft = Math.max(1, Math.ceil((total - read) / perDay));
    if (daysLeft > 730) return null;
    const date = new Date(today.getTime() + daysLeft * DAY_MS);
    return { perDay, daysLeft, date };
};
const formatShortDate = (d) => d.toLocaleDateString('nl-BE', { day: 'numeric', month: 'short' });
const formatMinutes = (m) => { const h = Math.floor(m / 60), r = Math.round(m % 60); return h ? `${h} u${r ? ` ${r} min` : ''}` : `${r} min`; };

// ---------- Uitdaging van de maand ----------
const MONTHLY_CHALLENGES = [
    { id: 'twee', title: 'Twee boeken uit', desc: 'Lees deze maand 2 boeken helemaal uit.', target: 2, measure: (c) => c.finished.length },
    { id: 'nieuweauteur', title: 'Een nieuwe stem', desc: 'Lees een boek uit van een auteur die je nog nooit las.', target: 1, measure: (c) => c.finished.filter(b => !c.earlierAuthors.has((b.author || '').trim().toLowerCase())).length },
    { id: 'leesdagen', title: 'Vijftien leesdagen', desc: 'Lees op 15 verschillende dagen deze maand.', target: 15, measure: (c) => c.days },
    { id: 'dik', title: 'Een stevige pil', desc: "Lees een boek van 400+ pagina's uit.", target: 1, measure: (c) => c.finished.filter(b => b.format !== 'audio' && parseInt(b.totalPages) >= 400).length },
    { id: 'formaat', title: 'Eens anders', desc: 'Lees een e-book of luister een audioboek uit.', target: 1, measure: (c) => c.finished.filter(b => b.format === 'ebook' || b.format === 'audio').length },
    { id: 'paginas', title: "800 pagina's", desc: "Lees samen 800 pagina's uit deze maand.", target: 800, measure: (c) => c.finished.filter(b => b.format !== 'audio').reduce((s, b) => s + (parseInt(b.totalPages) || 0), 0) },
    { id: 'reeks', title: 'Verder in de reeks', desc: 'Lees een boek uit dat deel is van een reeks.', target: 1, measure: (c) => c.finished.filter(b => b.seriesName).length },
    { id: 'week', title: 'Een week aan één stuk', desc: 'Lees 7 dagen op rij deze maand.', target: 7, measure: (c) => c.streak },
];

const computeMonthlyChallenge = (books, logs, now = new Date()) => {
    const y = now.getFullYear(), m = now.getMonth();
    const ch = MONTHLY_CHALLENGES[(y * 12 + m) % MONTHLY_CHALLENGES.length];
    const st = computeReaderStats(books, logs);
    const inMonth = (d) => d && d.getFullYear() === y && d.getMonth() === m;
    const allFinished = [];
    books.filter(b => b.shelfId !== 'wishlist').forEach(b => {
        if (isFinishedBook(b)) allFinished.push({ ...b, _fd: st.finishedDate(b) });
        (b.reads || []).forEach(r => { if (r.finishedAt) allFinished.push({ ...b, _fd: new Date(r.finishedAt) }); });
    });
    const finished = allFinished.filter(b => inMonth(b._fd));
    const monthStart = new Date(y, m, 1);
    const earlierAuthors = new Set(allFinished.filter(b => b._fd && b._fd < monthStart).map(b => (b.author || '').trim().toLowerCase()));
    const prefix = `${y}-${String(m + 1).padStart(2, '0')}-`;
    const dates = Array.from(new Set(logs.map(l => l.date).filter(d => d.startsWith(prefix)))).sort();
    let streak = 0, run = 0, prev = null;
    dates.forEach(d => { const cur = new Date(d + 'T12:00:00'); run = prev && Math.round((cur - prev) / DAY_MS) === 1 ? run + 1 : 1; streak = Math.max(streak, run); prev = cur; });
    const value = ch.measure({ finished, earlierAuthors, days: dates.length, streak });
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    return { ...ch, value, done: value >= ch.target, ratio: Math.min(1, value / ch.target), daysLeft: daysInMonth - now.getDate(), monthName: now.toLocaleDateString('nl-BE', { month: 'long' }) };
};

// ---------- Agenda-herinnering (.ics) ----------
// Een PWA kan geen meldingen plannen als de app dicht is; je agenda wel.
const makeDueDateIcs = (book, dueDate, placeName) => {
    const d = dueDate.replace(/-/g, '');
    const next = new Date(dueDate + 'T12:00:00'); next.setDate(next.getDate() + 1);
    const dEnd = toDateString(next).replace(/-/g, '');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const esc = (t) => String(t || '').replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
    return [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BoekenPlank//NL', 'CALSCALE:GREGORIAN',
        'BEGIN:VEVENT',
        `UID:boekenplank-${book.id}-${d}@boekenplank`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d}`,
        `DTEND;VALUE=DATE:${dEnd}`,
        `SUMMARY:${esc(`Terugbrengen: ${book.title}`)}`,
        `DESCRIPTION:${esc(`Breng "${book.title}" terug${placeName ? ' naar ' + placeName : ''}. (BoekenPlank)`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Morgen terugbrengen: ${book.title}`)}`, 'TRIGGER;RELATED=START:-PT15H', 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR', ''
    ].join('\r\n');
};

// ---------- Quote van een foto (tekstherkenning in de browser) ----------
// Tesseract.js wordt pas geladen als je de functie gebruikt (± 5 MB, daarna in de cache).
// De foto verlaat je toestel niet.
const loadScriptOnce = (src) => new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-src="${src}"]`);
    if (existing) { if (existing.dataset.loaded) resolve(); else { existing.addEventListener('load', resolve); existing.addEventListener('error', reject); } return; }
    const el = document.createElement('script');
    el.src = src; el.async = true; el.dataset.src = src;
    el.onload = () => { el.dataset.loaded = '1'; resolve(); };
    el.onerror = () => reject(new Error('Script laden mislukt'));
    document.head.appendChild(el);
});
const prepareOcrImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        const ctx = c.getContext('2d');
        ctx.filter = 'grayscale(1) contrast(1.25)';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c);
    };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
    img.src = url;
});
const cleanOcrText = (text) => String(text || '')
    .replace(/\r/g, '')
    .replace(/(\w)[-\u00AD]\n(\w)/g, '$1$2')       // afgebroken woorden weer aan elkaar
    .split(/\n\s*\n/).map(par => par.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(Boolean)
    .join('\n\n');
const readTextFromPhoto = async (file, onProgress) => {
    await loadScriptOnce('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
    const canvas = await prepareOcrImage(file);
    const extra = window.__BOEKENPLANK_OCR_PATHS || {};
    const worker = await window.Tesseract.createWorker(['nld', 'eng'], 1, {
        ...extra,
        logger: (m) => { if (onProgress && typeof m.progress === 'number') onProgress(m.status, m.progress); },
    });
    try {
        const { data } = await worker.recognize(canvas);
        return cleanOcrText(data.text);
    } finally {
        worker.terminate();
    }
};

// ---------- Aanraders ----------
const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9à-ÿ]+/g, ' ').trim();
const fromGoogleItem = (it) => {
    const v = it.volumeInfo || {};
    const isbn = (v.industryIdentifiers || []).map(x => normalizeIsbn(x.identifier)).find(Boolean) || '';
    return { key: it.id, title: v.title || '', author: (v.authors || []).join(', '), cover: bestGoogleCover(v.imageLinks), totalPages: v.pageCount || '', isbn, tags: (v.categories || []).join(', '), lang: v.language || '' };
};
const fetchRecommendations = async (seeds) => {
    const groups = [];
    for (const seed of seeds) {
        let items = [];
        const data = await googleBooks(seed.query, 12);
        if (data && data.items) items = data.items.map(fromGoogleItem);
        if (!items.length && seed.olQuery) {
            const ol = await fetchJson(`https://openlibrary.org/search.json?${seed.olQuery}&limit=12&fields=key,title,author_name,cover_i,isbn,number_of_pages_median`);
            items = (ol?.docs || []).map(d => ({ key: d.key, title: d.title, author: (d.author_name || []).join(', '), cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', totalPages: d.number_of_pages_median || '', isbn: (d.isbn || []).map(normalizeIsbn).find(Boolean) || '', tags: '' }));
        }
        groups.push({ ...seed, items });
        await sleep(250);
    }
    return groups;
};

// ---------- Vind dit boek: bib & boekhandel ----------
// Via Google binnen één site zoeken: werkt voor alle Vlaamse bibliotheken (*.bibliotheek.be)
// en blijft werken als een winkel haar zoekadressen verandert.
const FIND_PLACES = [
    { id: 'bib', label: 'In de bib', site: 'bibliotheek.be' },
    { id: 'sb', label: 'Standaard Boekhandel', site: 'standaardboekhandel.be' },
    { id: 'bol', label: 'bol', site: 'bol.com' },
];
const findBookUrl = (book, site) => {
    const isbn = normalizeIsbn(book.isbn);
    const q = isbn ? isbn : `"${book.title || ''}" ${book.author && !/^onbekend/i.test(book.author) ? book.author : ''}`;
    return `https://www.google.com/search?q=${encodeURIComponent(`${q} site:${site}`)}`;
};
function FindBookLinks({ book, compact = false }) {
    if (!book || !book.title) return null;
    return (
        <div className={compact ? '' : 'bg-white border border-stone-200 rounded-2xl p-4'}>
            {!compact && <p className="text-sm font-bold text-stone-800 mb-2">Vind dit boek</p>}
            <div className="flex flex-wrap gap-2">
                {FIND_PLACES.map(pl => (
                    <a key={pl.id} href={findBookUrl(book, pl.site)} target="_blank" rel="noopener noreferrer" className="text-xs font-bold bg-stone-50 border border-stone-200 hover:border-amber-400 text-stone-700 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                        {pl.id === 'bib' ? <Library size={13}/> : <Search size={13}/>} {pl.label}
                    </a>
                ))}
            </div>
        </div>
    );
}

// ---------- "Heb ik dit al?" ----------
function HaveItModal({ result, shelves, onClose, onScanAgain, onAddWishlist, onAddShelf, onOpenBook }) {
    const { loading, isbn, matches, info } = result;
    const where = (b) => b.shelfId === 'wishlist' ? 'op je wensenlijst' : (shelves.find(s => s.id === b.shelfId) ? `in "${shelves.find(s => s.id === b.shelfId).name}"` : 'in je kast');
    const status = (b) => {
        if (isStopped(b)) return 'Gestopt met lezen';
        if (isFinishedBook(b)) return timesRead(b) > 1 ? `Gelezen (${timesRead(b)}×)` : 'Gelezen';
        if ((parseInt(b.pagesRead) || 0) > 0) return `Bezig: ${Math.round((b.pagesRead / (b.totalPages || 1)) * 100)}%`;
        return 'Nog niet gelezen';
    };
    const has = matches && matches.length > 0;
    return (
        <div className="fixed inset-0 bg-black/80 flex items-end sm:items-center justify-center sm:p-4 z-[140] backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md shadow-2xl animate-fade-in max-h-[92dvh] overflow-y-auto" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center p-5 pb-2">
                    <h3 className="text-xl font-extrabold text-stone-800">Heb ik dit al?</h3>
                    <button onClick={onClose} className="text-stone-400 hover:text-stone-700 p-1.5 rounded-full" aria-label="Sluiten"><X size={22} /></button>
                </div>
                <div className="px-5 pb-5">
                    {loading ? (
                        <div className="py-10 flex flex-col items-center gap-3 text-stone-500 font-bold"><Loader2 className="animate-spin text-amber-500" size={28}/> ISBN {isbn} opzoeken...</div>
                    ) : has ? (
                        <>
                            <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-2xl p-4 mb-4">
                                <div className="bg-green-500 text-white rounded-full p-2 flex-shrink-0"><Check size={22} strokeWidth={3}/></div>
                                <div><p className="font-extrabold text-green-800 text-lg leading-tight">Ja, die heb je al</p><p className="text-sm text-green-700">Niet nog eens kopen.</p></div>
                            </div>
                            <div className="space-y-2">
                                {matches.map(b => (
                                    <button key={b.id} onClick={() => onOpenBook(b)} className="w-full flex items-center gap-3 p-2 rounded-xl border border-stone-200 bg-stone-50 hover:border-amber-400 text-left">
                                        <div className="w-12 aspect-[2/3] relative overflow-hidden book-cover bg-stone-200 flex-shrink-0">{b.cover && <img src={b.cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}</div>
                                        <div className="min-w-0">
                                            <p className="font-bold text-stone-800 truncate">{b.title}</p>
                                            <p className="text-xs text-stone-500">{status(b)}, {where(b)}{b._owner ? ` (van ${b._owner})` : ''}</p>
                                        </div>
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4">
                                <div className="bg-amber-500 text-white rounded-full p-2 flex-shrink-0"><Book size={22}/></div>
                                <div><p className="font-extrabold text-amber-900 text-lg leading-tight">Nog niet in je kast</p><p className="text-sm text-amber-800">Ook niet op je wensenlijst.</p></div>
                            </div>
                            {info && info.found ? (
                                <div className="flex gap-3 items-start mb-4">
                                    <div className="w-16 aspect-[2/3] relative overflow-hidden book-cover bg-stone-200 flex-shrink-0">{info.cover && <img src={info.cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}</div>
                                    <div className="min-w-0"><p className="font-bold text-stone-800">{info.title}</p><p className="text-sm text-stone-500">{info.author}</p>{info.totalPages ? <p className="text-xs text-stone-500 mt-1">{info.totalPages} pagina's</p> : null}</div>
                                </div>
                            ) : (
                                <p className="text-sm text-stone-500 mb-4">ISBN {isbn}. {navigator.onLine ? 'De gegevens van dit boek zijn online niet gevonden.' : 'Je bent offline, dus de titel kon niet opgezocht worden.'}</p>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                                <button onClick={onAddWishlist} className="bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5"><Star size={16}/> Op wensenlijst</button>
                                <button onClick={onAddShelf} className="bg-white border border-stone-200 hover:border-stone-400 text-stone-700 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5"><Plus size={16}/> In mijn kast</button>
                            </div>
                            {info && info.found && <div className="mt-3"><FindBookLinks book={{ ...info, isbn }} compact /></div>}
                        </>
                    )}
                    {!loading && <button onClick={onScanAgain} className="w-full mt-3 py-3 rounded-xl font-bold text-sm text-stone-600 hover:bg-stone-100 flex items-center justify-center gap-2"><ScanSearch size={16}/> Nog een boek checken</button>}
                </div>
            </div>
        </div>
    );
}

// ---------- "Wat lees ik hierna?" ----------
function WhatNextModal({ books, shelves, onClose, onOpenBook }) {
    const [format, setFormat] = useState('alle');
    const [length, setLength] = useState('alle');
    const [includeWishlist, setIncludeWishlist] = useState(false);
    const [seed, setSeed] = useState(() => Math.random());

    // Volgende deel in een reeks die je aan het lezen bent
    const nextInSeries = (() => {
        const bySeries = {};
        books.forEach(b => { if (b.seriesName) (bySeries[b.seriesName.trim().toLowerCase()] ||= []).push(b); });
        const out = [];
        Object.values(bySeries).forEach(list => {
            const done = list.filter(isFinishedBook).map(b => parseFloat(b.seriesNumber)).filter(n => !isNaN(n));
            if (!done.length) return;
            const maxDone = Math.max(...done);
            const next = list.filter(b => !isFinishedBook(b) && !isStopped(b) && parseFloat(b.seriesNumber) > maxDone).sort((a, b) => parseFloat(a.seriesNumber) - parseFloat(b.seriesNumber))[0];
            if (next) out.push(next);
        });
        return out.slice(0, 4);
    })();

    const candidates = books.filter(b => {
        if (isFinishedBook(b) || isStopped(b)) return false;
        if ((parseInt(b.pagesRead) || 0) > 0) return false;
        if (b.shelfId === 'wishlist' && !includeWishlist) return false;
        if (format !== 'alle' && (b.format || 'fysiek') !== format) return false;
        const p = parseInt(b.totalPages) || 0;
        if (length === 'kort' && !(p > 0 && p < 250)) return false;
        if (length === 'middel' && !(p >= 250 && p <= 450)) return false;
        if (length === 'lang' && !(p > 450)) return false;
        return true;
    });
    const pick = candidates.length ? candidates[Math.floor(seed * candidates.length) % candidates.length] : null;
    const shelfName = (b) => b.shelfId === 'wishlist' ? 'Wensenlijst' : (shelves.find(s => s.id === b.shelfId)?.name || '');

    const Chip = ({ active, onClick, children }) => (
        <button type="button" onClick={onClick} className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${active ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'}`}>{children}</button>
    );

    return (
        <div className="fixed inset-0 bg-stone-950/70 flex items-end sm:items-center justify-center sm:p-4 z-[120] backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92dvh] animate-fade-in" onClick={e => e.stopPropagation()}>
                <div className="flex justify-between items-center p-5 pb-3">
                    <h3 className="text-2xl font-bold text-stone-800">Wat lees ik hierna?</h3>
                    <button onClick={onClose} className="text-stone-400 hover:text-stone-700 p-1.5 rounded-full" aria-label="Sluiten"><X size={22} /></button>
                </div>
                <div className="px-5 pb-5 overflow-y-auto">
                    <div className="flex flex-wrap gap-2 mb-2">
                        {[['alle', 'Alles'], ['fysiek', 'Papier'], ['ebook', 'E-book'], ['audio', 'Audio']].map(([k, l]) => <Chip key={k} active={format === k} onClick={() => setFormat(k)}>{l}</Chip>)}
                    </div>
                    <div className="flex flex-wrap gap-2 mb-2">
                        {[['alle', 'Elke lengte'], ['kort', 'Kort (< 250 p.)'], ['middel', 'Gemiddeld'], ['lang', 'Lang (450+ p.)']].map(([k, l]) => <Chip key={k} active={length === k} onClick={() => setLength(k)}>{l}</Chip>)}
                    </div>
                    <label className="flex items-center gap-2 text-sm font-medium text-stone-600 mb-5 cursor-pointer">
                        <input type="checkbox" checked={includeWishlist} onChange={e => setIncludeWishlist(e.target.checked)} className="w-4 h-4 accent-amber-500" /> Ook boeken van mijn wensenlijst
                    </label>

                    {pick ? (
                        <div className="flex gap-4 items-start bg-stone-50 border border-stone-200 rounded-2xl p-4 animate-fade-in" key={pick.id}>
                            <div className="w-24 aspect-[2/3] relative overflow-hidden book-cover bg-stone-200 flex-shrink-0 flex items-center justify-center">
                                {pick.cover ? <img src={pick.cover} alt="" className="absolute inset-0 w-full h-full object-cover" /> : <Book className="text-stone-400" size={28} />}
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-xl font-bold text-stone-800 leading-tight">{pick.title}</p>
                                <p className="text-sm text-stone-500 mt-1">{pick.author}</p>
                                <p className="text-xs text-stone-500 mt-2">{[shelfName(pick), pick.totalPages ? `${pick.totalPages} ${pick.format === 'audio' ? 'min.' : "pagina's"}` : null].filter(Boolean).join(', ')}</p>
                                <div className="flex flex-wrap gap-2 mt-4">
                                    <button onClick={() => onOpenBook(pick, 'leessessie')} className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl font-bold text-sm flex items-center gap-1.5"><Play size={14} fill="currentColor" /> Begin met lezen</button>
                                    <button onClick={() => setSeed(Math.random())} disabled={candidates.length < 2} className="bg-white border border-stone-200 text-stone-700 px-3 py-2 rounded-xl font-bold text-sm flex items-center gap-1.5 disabled:opacity-40"><RefreshCw size={14} /> Iets anders</button>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <p className="text-sm text-stone-500 bg-stone-50 border border-stone-200 rounded-2xl p-4">Geen ongelezen boeken die passen. Probeer een andere lengte of neem je wensenlijst mee.</p>
                    )}
                    <p className="text-xs text-stone-400 mt-2">Gekozen uit {candidates.length} ongelezen boek{candidates.length === 1 ? '' : 'en'}.</p>

                    {nextInSeries.length > 0 && (
                        <div className="mt-6">
                            <h4 className="font-bold text-stone-800 mb-2">Volgende deel in je reeksen</h4>
                            <div className="space-y-2">
                                {nextInSeries.map(b => (
                                    <button key={b.id} onClick={() => onOpenBook(b, 'overzicht')} className="w-full flex items-center gap-3 p-2 rounded-xl border border-stone-200 bg-white hover:border-amber-400 text-left">
                                        <div className="w-9 h-12 relative overflow-hidden book-cover bg-stone-200 flex-shrink-0">{b.cover && <img src={b.cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}</div>
                                        <div className="min-w-0"><p className="font-bold text-sm text-stone-800 truncate">{b.title}</p><p className="text-xs text-stone-500">{b.seriesName}, deel {b.seriesNumber}</p></div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ---------- Jaaroverzicht als afbeelding (om te delen) ----------
const makeYearImage = async ({ year, name, finished, pages, days, longest, topAuthor, avgRating }) => {
    try { await Promise.all([document.fonts.load('800 80px Manrope'), document.fonts.load('600 30px Manrope')]); } catch (e) {}
    const W = 1080, H = 1350, M = 90;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    const font = (w, s) => `${w} ${s}px Manrope, system-ui, sans-serif`;
    const fit = (text, maxW) => { let t = String(text); if (x.measureText(t).width <= maxW) return t; while (t.length > 1 && x.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
    const accent = (x0, y0, x1, y1) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#FBBF24'); g.addColorStop(1, '#F97316'); return g; };
    const roundRect = (rx, ry, rw, rh, r) => { x.beginPath(); x.moveTo(rx + r, ry); x.arcTo(rx + rw, ry, rx + rw, ry + rh, r); x.arcTo(rx + rw, ry + rh, rx, ry + rh, r); x.arcTo(rx, ry + rh, rx, ry, r); x.arcTo(rx, ry, rx + rw, ry, r); x.closePath(); };

    x.fillStyle = '#111216'; x.fillRect(0, 0, W, H);
    const glow = x.createRadialGradient(W - 120, 140, 10, W - 120, 140, 520);
    glow.addColorStop(0, 'rgba(249,115,22,0.22)'); glow.addColorStop(1, 'rgba(249,115,22,0)');
    x.fillStyle = glow; x.fillRect(0, 0, W, H);

    // Logo
    x.fillStyle = accent(M, 70, M + 56, 126); roundRect(M, 70, 56, 56, 14); x.fill();
    x.strokeStyle = '#FFFFFF'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath();
    [16, 25, 34].forEach(dx => { x.moveTo(M + dx, 86); x.lineTo(M + dx, 110); });
    x.moveTo(M + 40, 86); x.lineTo(M + 46, 110); x.stroke();
    x.fillStyle = '#FFFFFF'; x.font = font(800, 34); x.fillText('Boeken', M + 76, 110);
    const bw = x.measureText('Boeken').width; x.fillStyle = '#F59E0B'; x.fillText('Plank', M + 76 + bw, 110);

    x.fillStyle = '#F3F3F4'; x.font = font(800, 72); x.fillText(`Mijn leesjaar ${year}`, M, 260);
    if (name) { x.fillStyle = '#9EA1A9'; x.font = font(600, 30); x.fillText(name, M, 308); }

    x.fillStyle = accent(M, 360, M + 300, 540); x.font = font(800, 230); x.fillText(String(finished.length), M - 6, 545);
    const numW = x.measureText(String(finished.length)).width;
    x.fillStyle = '#F3F3F4'; x.font = font(700, 36); x.fillText(finished.length === 1 ? 'boek uitgelezen' : 'boeken uitgelezen', M + numW + 24, 525);

    const stats = [[pages.toLocaleString('nl-BE'), "pagina's"], [String(days), 'leesdagen'], [String(longest), 'dagen op rij']];
    stats.forEach(([v, l], i) => {
        const sx = M + i * 310;
        x.fillStyle = '#1A1C21'; roundRect(sx, 600, 280, 120, 20); x.fill();
        x.fillStyle = '#F3F3F4'; x.font = font(800, 52); x.fillText(v, sx + 24, 668);
        x.fillStyle = '#9EA1A9'; x.font = font(600, 24); x.fillText(l, sx + 24, 702);
    });

    let y = 800;
    x.fillStyle = '#F3F3F4'; x.font = font(800, 32); x.fillText('Uitgelezen', M, y);
    const extra = [topAuthor ? `Meest gelezen: ${topAuthor}` : null, avgRating ? `Gem. score ${avgRating.toFixed(1)}/5` : null].filter(Boolean).join('   ');
    if (extra) { x.fillStyle = '#9EA1A9'; x.font = font(600, 22); x.textAlign = 'right'; x.fillText(fit(extra, 560), W - M, y); x.textAlign = 'left'; }
    y += 50;

    // Staafjes per maand onderaan
    const chartTop = H - 200, chartH = 100;
    const maxItems = Math.max(1, Math.floor((chartTop - 50 - y) / 72));
    const shown = finished.length > maxItems ? maxItems - 1 : finished.length;
    finished.slice(0, shown).forEach(b => {
        x.fillStyle = '#F3F3F4'; x.font = font(700, 28); x.fillText(fit(b.title, W - 2 * M), M, y);
        if (b.author) { x.fillStyle = '#9EA1A9'; x.font = font(500, 21); x.fillText(fit(b.author, W - 2 * M), M, y + 28); }
        y += 72;
    });
    if (finished.length > shown) { x.fillStyle = '#9EA1A9'; x.font = font(600, 24); x.fillText(`en nog ${finished.length - shown} andere`, M, y); }

    const perMonth = Array.from({ length: 12 }, (_, m) => finished.filter(b => b._fd && b._fd.getMonth() === m).length);
    const maxM = Math.max(1, ...perMonth);
    const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    const slot = (W - 2 * M) / 12;
    perMonth.forEach((n, m) => {
        const bx = M + m * slot + 8, bwid = slot - 16;
        const bh = n > 0 ? Math.max(10, (n / maxM) * chartH) : 6;
        x.fillStyle = n > 0 ? accent(bx, chartTop + chartH - bh, bx, chartTop + chartH) : '#23262C';
        roundRect(bx, chartTop + chartH - bh, bwid, bh, 6); x.fill();
        x.fillStyle = '#6E717A'; x.font = font(700, 20); x.textAlign = 'center'; x.fillText(months[m], bx + bwid / 2, chartTop + chartH + 34); x.textAlign = 'left';
    });

    return new Promise(resolve => c.toBlob(resolve, 'image/png'));
};

const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};

function BookList({ books, onSelect, isDragMode, onDragStart, allLibraries }) {
    return (
        <React.Fragment>
            {books.map(book => {
                const progress = book.totalPages > 0 ? Math.min(100, Math.round((book.pagesRead / book.totalPages) * 100)) : 0;
                const isFinished = progress === 100 && book.totalPages > 0;
                
                // Bibliotheek Label Logica
                const library = book.borrowedLibraryId && allLibraries ? allLibraries.find(l => l.id === book.borrowedLibraryId) : null;
                const badgeColor = library ? library.color : 'bg-blue-500';
                const badgeText = library ? library.name : (book.borrowedPerson ? `Van ${book.borrowedPerson}` : 'Geleend');

                return (
                    <div 
                        key={book.id} 
                        draggable={isDragMode}
                        onDragStart={(e) => isDragMode && onDragStart(e, book.id)}
                        className={`group relative flex flex-col transition-all hover:-translate-y-2 ${isDragMode ? 'cursor-move animate-pulse-slow ring-2 ring-amber-500 rounded-2xl bg-white p-1' : 'cursor-pointer'}`} 
                        onClick={() => !isDragMode && onSelect(book)}
                    >
                        <div className={`aspect-[2/3] book-cover overflow-hidden mb-2 relative ${book._owner ? 'ring-2 ring-purple-300 bg-purple-50' : 'bg-stone-200'}`}>
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center"><Book className="text-stone-300 mb-1" size={24} /><span className="text-[8px] sm:text-[9px] font-bold text-stone-400 leading-tight line-clamp-3">{book.title}</span></div>
                            {book.cover && !book.cover.includes('placeholder') && (<img src={book.cover} alt={book.title} loading="lazy" className="absolute inset-0 w-full h-full object-cover" draggable="false" onError={(e) => { e.currentTarget.style.display = 'none'; }} />)}
                            
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-stone-900/90 to-transparent p-1 pt-6 transform translate-y-full group-hover:translate-y-0 transition-transform">
                                <p className="text-[9px] sm:text-[10px] text-white font-bold text-center">{book.pagesRead} / {book.totalPages || '?'} {book.format === 'audio' ? 'm.' : 'p.'}</p>
                            </div>
                            
                            {/* DYNAMISCH GELEEND LABEL */}
                            {book.isBorrowed && (
                                <div className={`absolute top-1.5 left-1/2 transform -translate-x-1/2 text-white px-2 py-0.5 rounded-md shadow-md text-[8px] font-black tracking-widest uppercase z-10 flex items-center gap-1 whitespace-nowrap ${badgeColor}`}>
                                    <ArrowDown size={10} strokeWidth={3}/> {badgeText}
                                </div>
                            )}

                            {/* Icoontjes in de linker bovenhoek */}
                            <div className="absolute top-1.5 left-1.5 flex flex-col gap-1">
                                {book.shelfId === 'wishlist' && (<div className="bg-amber-500 text-white p-1.5 rounded-full shadow-md"><Star size={12} fill="white" strokeWidth={0} /></div>)}
                                {book.format === 'audio' && (<div className="bg-purple-500 text-white p-1.5 rounded-full shadow-md"><Headphones size={12} /></div>)}
                                {book.format === 'ebook' && (<div className="bg-blue-500 text-white p-1.5 rounded-full shadow-md"><Tablet size={12} /></div>)}
                            </div>

                            {book.status === 'gestopt' && (
                                <div className="absolute bottom-1.5 left-1.5 bg-stone-900/85 text-white px-1.5 py-0.5 rounded text-[9px] font-bold z-10 flex items-center gap-1"><CircleSlash size={9}/> Gestopt</div>
                            )}
                            {book.reads && book.reads.length > 0 && (
                                <div className="absolute bottom-1.5 right-1.5 bg-amber-500 text-white px-1.5 py-0.5 rounded text-[9px] font-bold z-10 flex items-center gap-0.5"><RotateCcw size={9}/> {book.reads.length + (isFinished ? 1 : 0)}×</div>
                            )}

                            {/* Voltooid / Uitleen Icoontjes rechts */}
                            <div className="absolute top-1.5 right-1.5 flex flex-col gap-1">
                                {isFinished && (<div className="bg-green-500 text-white p-1 rounded-full shadow-md"><Check size={12} strokeWidth={4} /></div>)}
                                {book.lentTo && !isFinished && (<div className="bg-blue-500 text-white p-1 rounded-full shadow-md"><UserCheck size={12} strokeWidth={3} /></div>)}
                            </div>

                            {isDragMode && (<div className="absolute inset-0 bg-amber-500/20 flex items-center justify-center backdrop-blur-[1px]"><GripVertical size={32} className="text-white drop-shadow-md"/></div>)}
                        </div>
                        {!isDragMode && <div className="w-full bg-stone-200/80 rounded-full h-1 mb-1"><div className={`h-full rounded-full ${isFinished ? 'bg-green-500' : 'bg-gradient-to-r from-amber-400 to-orange-500'}`} style={{ width: `${progress}%` }}></div></div>}
                        <h4 className="font-bold text-[10px] sm:text-xs text-stone-800 leading-tight line-clamp-2">{book.title}</h4>
                        {book._owner && <p className="text-[9px] text-purple-600 font-bold truncate mt-0.5">👤 Van {book._owner}</p>}
                    </div>
                );
            })}
        </React.Fragment>
    );
}

const root = createRoot(document.getElementById('root'));
root.render(<BoekenApp />);
