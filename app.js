/* ==========================================================================
   Sistem Pengurusan Jadual Waktu — app.js

   1.  Helpers
   2.  Data            (teachers, subjects, TIER_CONFIG)
   3.  Translations    (BM / EN)
   4.  State & storage
   5.  Config accessors
   6.  Scheduling engine  (slots, locked cells, clash detection, auto-fill)
   7.  Rendering          (timetable grid, navigation, toast)
   8.  Pages              (index, admin, teacher, student, profile, settings, login)
   9.  Relief / replacement panel
   10. Boot
   ========================================================================== */
'use strict';


/* ==========================================================================
   1. HELPERS
   ========================================================================== */

const $ = id => document.getElementById(id);

/** Minutes since midnight, e.g. toMinutes(7, 30) -> 450. */
const toMinutes = (hours, mins = 0) => hours * 60 + mins;

const pad = number => String(number).padStart(2, '0');

/** 450 -> "7:30 AM". */
function formatTime(totalMinutes) {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    const suffix = totalMinutes >= 720 ? 'PM' : 'AM';

    return `${hours % 12 || 12}:${pad(mins)} ${suffix}`;
}

/** Build <option> tags from [value, label] pairs. */
const buildOptions = pairs =>
    pairs.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');

/** Set a <select>'s value and run `onChange(newValue)` when it changes. */
function bindSelect(id, value, onChange) {
    $(id).value = value;
    $(id).onchange = event => onChange(event.target.value);
}

function readJSON(key, fallback) {
    try {
        return JSON.parse(localStorage.getItem(key)) || fallback;
    } catch (error) {
        return fallback;
    }
}


/* ==========================================================================
   2. DATA
   ========================================================================== */

const TEACHERS = {
    a: 'Pn. Aminah',
    b: 'En. Razak',
    c: 'Cik Farah',
    d: 'Pn. Mei Ling',
    e: 'En. Jofri',
    f: 'Pn. Rosnah (Pembantu)',
    g: 'Dr. Hafiz',
    h: 'Dr. Nurul',
    i: 'En. Lim',
};

/** Soft pastel colours used for subject blocks. */
const COLORS = ['#ffd6d6', '#ffeab0', '#cdf0d2', '#c8e2ff', '#e0d0ff', '#ffd0e8', '#c2f0ea'];

const CLASSROOM = 'Bilik Darjah';
const SCIENCE_LAB = 'Makmal Sains';

/**
 * Create a subject definition.
 *   hours     total periods per week          block  periods in one block
 *   teacher   key of TEACHERS                 room   default venue
 *   options   { assistant, stream, kind }
 */
function createSubject(id, bm, en, hours, block, teacher, room, color, options = {}) {
    return { id, bm, en, hours, block, teacher, room, color, ...options };
}

const PRIMARY_SUBJECTS = [
    createSubject('bm', 'Bahasa Melayu',  'Malay',        6, 1, 'a', CLASSROOM, COLORS[0]),
    createSubject('mt', 'Matematik',      'Mathematics',  6, 1, 'b', CLASSROOM, COLORS[1]),
    createSubject('bi', 'Bahasa Inggeris','English',      4, 1, 'c', CLASSROOM, COLORS[3]),
    createSubject('sn', 'Sains',          'Science',      4, 1, 'd', CLASSROOM, COLORS[2]),
    createSubject('pj', 'Pend. Jasmani',  'PE',           2, 2, 'e', 'Padang',  COLORS[4]),
    createSubject('pi', 'Pend. Islam',    'Islamic Ed.',  3, 1, 'i', CLASSROOM, COLORS[5]),
];

const SECONDARY_CORE_SUBJECTS = [
    createSubject('bm',  'Bahasa Melayu',  'Malay',          4, 1, 'a', CLASSROOM,    COLORS[0]),
    createSubject('mt',  'Matematik',      'Mathematics',    5, 1, 'b', CLASSROOM,    COLORS[1]),
    createSubject('bi',  'Bahasa Inggeris','English',        4, 1, 'c', CLASSROOM,    COLORS[3]),
    createSubject('sn',  'Sains (Amali)',  'Science (Lab)',  4, 2, 'd', SCIENCE_LAB,  COLORS[2]),
    createSubject('rbt', 'RBT (Bengkel)',  'RBT (Workshop)', 3, 3, 'e', 'Bengkel RBT',COLORS[4]),
    createSubject('pi',  'Pend. Islam',    'Islamic Ed.',    3, 1, 'i', CLASSROOM,    COLORS[5]),
];

/**
 * One entry per institution tier.  Each tier has one or more "subs"
 * (stage / session / programme) that define its time grid and subjects.
 *   step    default period length in minutes
 *   recess  [start, end] in minutes, or omitted when there is no fixed recess
 */
const TIER_CONFIG = {

    tadika: {
        name: 'Tadika',
        step: 15,
        subs: {
            _: {
                cls: 'Tadika Cerdik',
                start: toMinutes(8),
                end: toMinutes(12),
                subjects: [
                    createSubject('ct', 'Circle Time',    'Circle Time',  5, 2, 'a', 'Bilik Aktiviti', COLORS[0], { assistant: 'f' }),
                    createSubject('sr', 'Sarapan',        'Breakfast',    5, 2, 'a', 'Dewan Makan',    COLORS[1], { assistant: 'f' }),
                    createSubject('al', 'Aktiviti Luar',  'Outdoor Play', 3, 2, 'e', 'Padang',         COLORS[2], { assistant: 'f' }),
                    createSubject('bm', 'Bahasa Melayu',  'Malay',        4, 2, 'c', 'Bilik Aktiviti', COLORS[3], { assistant: 'f' }),
                    createSubject('mt', 'Matematik Awal', 'Early Maths',  3, 2, 'b', 'Bilik Aktiviti', COLORS[4], { assistant: 'f' }),
                ],
            },
        },
    },

    sk: {
        name: 'SK',
        step: 30,
        subs: {
            t1: {
                label: 'Tahap 1 (Tahun 1–3)',
                cls: 'Tahun 3 Bijak',
                start: toMinutes(7, 30),
                end: toMinutes(13),
                recess: [toMinutes(9, 30), toMinutes(10)],
                subjects: PRIMARY_SUBJECTS,
            },
            t2: {
                label: 'Tahap 2 (Tahun 4–6)',
                cls: 'Tahun 5 Cekap',
                start: toMinutes(7, 30),
                end: toMinutes(13),
                recess: [toMinutes(10), toMinutes(10, 30)],
                subjects: PRIMARY_SUBJECTS,
            },
        },
    },

    smk: {
        name: 'SMK',
        step: 30,
        subs: {
            pagi: {
                label: 'Sesi Pagi (Tingkatan 4–5)',
                start: toMinutes(7, 20),
                end: toMinutes(13, 10),
                recess: [toMinutes(10), toMinutes(10, 20)],
                subjects: [
                    ...SECONDARY_CORE_SUBJECTS,
                    createSubject('sj', 'Sejarah',       'History',    2, 1, 'g', CLASSROOM,   COLORS[6]),
                    // Upper-form elective streams (Aliran)
                    createSubject('fz', 'Fizik',         'Physics',    4, 2, 'g', SCIENCE_LAB, COLORS[2], { stream: 'sn' }),
                    createSubject('km', 'Kimia',         'Chemistry',  4, 2, 'h', SCIENCE_LAB, COLORS[3], { stream: 'sn' }),
                    createSubject('pa', 'Prinsip Akaun', 'Accounting', 4, 2, 'i', CLASSROOM,   COLORS[1], { stream: 'sa' }),
                    createSubject('ek', 'Ekonomi',       'Economics',  3, 1, 'h', CLASSROOM,   COLORS[4], { stream: 'sa' }),
                ],
            },
            petang: {
                label: 'Sesi Petang (Tingkatan 1–3)',
                cls: 'Tingkatan 2 Bestari',
                start: toMinutes(13),
                end: toMinutes(18, 40),
                recess: [toMinutes(15, 30), toMinutes(15, 50)],
                subjects: [
                    ...SECONDARY_CORE_SUBJECTS,
                    createSubject('sj', 'Sejarah',  'History',   2, 1, 'g', CLASSROOM, COLORS[6]),
                    createSubject('gg', 'Geografi', 'Geography', 2, 1, 'h', CLASSROOM, COLORS[1]),
                ],
            },
        },
    },

    uni: {
        name: 'College/University',
        step: 60,
        subs: {
            cs: {
                label: 'Sains Komputer — Sem 3',
                cls: 'BCS Sem 3',
                start: toMinutes(8),
                end: toMinutes(22),
                subjects: [
                    createSubject('ck', 'CSC204 Kuliah',   'CSC204 Lecture',  2, 2, 'g', 'Dewan Kuliah',      COLORS[0], { kind: 'Kuliah' }),
                    createSubject('ct', 'CSC204 Tutorial', 'CSC204 Tutorial', 1, 1, 'h', 'Bilik Tutorial',    COLORS[1], { kind: 'Tutorial' }),
                    createSubject('ca', 'CSC204 Amali',    'CSC204 Lab',      2, 2, 'h', 'Makmal Komputer',   COLORS[2], { kind: 'Amali' }),
                    createSubject('nk', 'NET210 Kuliah',   'NET210 Lecture',  2, 2, 'g', 'Dewan Kuliah',      COLORS[3], { kind: 'Kuliah' }),
                    createSubject('na', 'NET210 Amali',    'NET210 Lab',      1, 1, 'i', 'Makmal Rangkaian',  COLORS[6], { kind: 'Amali' }),
                ],
            },
            bus: {
                label: 'Perniagaan — Sem 1',
                cls: 'BBA Sem 1',
                start: toMinutes(8),
                end: toMinutes(22),
                subjects: [
                    createSubject('mk', 'MKT101 Kuliah',   'MKT101 Lecture',  2, 2, 'h', 'Dewan Kuliah',   COLORS[4], { kind: 'Kuliah' }),
                    createSubject('mt', 'MKT101 Tutorial', 'MKT101 Tutorial', 1, 1, 'g', 'Bilik Tutorial', COLORS[5], { kind: 'Tutorial' }),
                    createSubject('ak', 'ACC102 Kuliah',   'ACC102 Lecture',  2, 2, 'g', 'Dewan Kuliah',   COLORS[6], { kind: 'Kuliah' }),
                    createSubject('aa', 'ACC102 Amali',    'ACC102 Lab',      1, 1, 'h', 'Makmal Akaun',   COLORS[1], { kind: 'Amali' }),
                ],
            },
        },
    },
};


/* ==========================================================================
   3. TRANSLATIONS
   ========================================================================== */

const TRANSLATIONS = {
    bm: {
        // Log out profile
        profile: 'Profil', settings: 'Tetapan', logout: 'Log Keluar',
        logoutTitle: 'Pengesahan Log Keluar', 
        logoutConfirm: 'Adakah anda pasti mahu log keluar? (Are you sure you want to logout?)',
        cancel: 'Batal', yesLogout: 'Ya, Log Keluar',
        save: 'Simpan', saved: 'Disimpan!', language: 'Bahasa', guest: 'Tetamu',
        login: 'Log Masuk', tabRegister: 'Daftar',
        loginBadge: 'PORTAL AKADEMIK & STAF',
        loginSubtitle: 'Sistem Pengurusan Jadual Waktu',
        loginFooter: 'Urus sesi, elak pertembungan bilik dan eksport jadual di satu tempat.',
        welcome: 'Selamat kembali', welcomeSub: 'Log masuk untuk mengakses ruang kerja jadual waktu anda.',
        joinTitle: 'Cipta akaun anda', joinSub: 'Daftar untuk mula mengurus jadual waktu.',
        fullName: 'Nama Penuh', email: 'Alamat E-mel', password: 'Kata Laluan', confirmPw: 'Sahkan Kata Laluan',
        show: 'Tunjuk', hide: 'Sembunyi',
        submitLogin: 'Buka Jadual Waktu', submitRegister: 'Cipta Akaun',
        switchToRegisterPrompt: 'Baru dengan sistem ini?', switchToRegisterLink: 'Cipta akaun',
        switchToLoginPrompt: 'Sudah ada akaun?', switchToLoginLink: 'Log masuk',
        demoHint: 'Akaun demo (kata laluan demo1234): admin@spjw.my · teacher@spjw.my · student@spjw.my',
        errFields: 'Sila isi semua ruangan.', errEmail: 'Alamat e-mel tidak sah.',
        errShort: 'Kata laluan mesti sekurang-kurangnya 6 aksara.', errMismatch: 'Kata laluan tidak sepadan.',
        errExists: 'E-mel ini sudah didaftarkan.', errBad: 'E-mel atau kata laluan salah.',
        okWelcome: 'Selamat datang, ',
        roleLabel: 'Saya ialah',
        loginRequired: 'Log masuk untuk mengakses jadual waktu.',
        errAccess: 'Anda tidak mempunyai akses ke halaman itu.',
        logoutFinalTitle: 'Pengesahan Akhir',
        logoutFinalConfirm: 'Anda akan dikembalikan ke halaman utama dan perlu memasukkan nama semula. Teruskan?',
        logoutNow: 'Log Keluar Sekarang',
        // Navigation & landing
        home: 'Utama', admin: 'Admin', teacher: 'Guru/Pensyarah', student: 'Pelajar/Ibu Bapa',
        hero: 'Jadual waktu yang faham waktu Malaysia.',
        herosub: 'Tadika, SK, SMK dan IPT dalam satu sistem.',
        pick: 'Peringkat institusi', name: 'Nama anda',
        f1: 'SMK: Sesi Pagi dan Petang dengan rehat dan Jumaat yang dikunci.',
        f2: 'SK: Rehat berperingkat untuk Tahap 1 dan Tahap 2.',
        f3: 'IPT: Kuliah, Tutorial dan Amali dalam grid sejam.',
        f4: 'Blok Solat Jumaat ikut Sabah/Sarawak atau Semenanjung.',
        // Admin controls
        week: 'Minggu bekerja', jumaat: 'Solat Jumaat', option: 'Pilihan', stream: 'Aliran',
        science: 'Sains', arts: 'Sastera',
        avail: 'Blok belum diletak', reset: 'Kosongkan', undo: 'Batal', auto: 'Isi auto',
        print: 'Cetak jadual rasmi', periods: 'masa',
        lg_ok: 'Sah', lg_bad: 'Bertembung', lg_lock: 'Dikunci',
        // Locked cells
        lock_rest: 'Waktu Rehat', lock_assembly: 'Perhimpunan', lock_jumaat: 'Solat Jumaat',
        // Relief / replacement
        relief: 'Jadual Guru Ganti', absent: 'Guru tidak hadir', period: 'Masa',
        assign: 'Tugaskan', copy: 'Salin untuk WhatsApp', copied: 'Disalin!', clear: 'Kosongkan senarai',
        swap: 'Gantian Kelas & Tukar Bilik', kind: 'Jenis',
        kind_room: 'Tukar bilik', kind_replacement: 'Kelas ganti', publish: 'Terbitkan notis',
        // Messages
        clash_teacher: 'Bertembung: guru mengajar di Kelas B',
        clash_room: 'Bertembung: bilik digunakan Kelas B',
        clash_cohort: 'Bertembung: kohort sudah ada kelas',
        clash_lock: 'Slot dikunci', clash_out: 'Blok melebihi grid',
        placed: 'Blok diletakkan', pickFirst: 'Pilih blok dahulu', assigned: 'Guru ganti ditugaskan',
        // Teacher & student
        weekly: 'Jadual penuh', today: 'Jadual hari ini', now: 'Sedang berlangsung', next: 'Seterusnya',
        banner: 'Anda ditugaskan ganti', reliefTag: 'Guru Ganti', load: 'Jumlah masa',
        noNotices: 'Tiada notis hari ini',
    },
    en: {
        //logout button
        profile: 'Profile', settings: 'Settings', logout: 'Logout',
        logoutTitle: 'Confirm Logout',
        logoutConfirm: 'Are you sure you want to logout?',
        cancel: 'Cancel', yesLogout: 'Yes, Logout',
        save: 'Save', saved: 'Saved!', language: 'Language', guest: 'Guest',
        login: 'Log In', tabRegister: 'Register',
        loginBadge: 'ACADEMIC & STAFF PORTAL',
        loginSubtitle: 'Smart Class & Room Scheduling System',
        loginFooter: 'Manage sessions, prevent room clashes, and export schedules in one place.',
        welcome: 'Welcome back', welcomeSub: 'Sign in to access your timetable workspace.',
        joinTitle: 'Create your account', joinSub: 'Register to start managing timetables.',
        fullName: 'Full Name', email: 'Email Address', password: 'Password', confirmPw: 'Confirm Password',
        show: 'Show', hide: 'Hide',
        submitLogin: 'Open Timetable', submitRegister: 'Create Account',
        switchToRegisterPrompt: 'New to the timetable system?', switchToRegisterLink: 'Create an account',
        switchToLoginPrompt: 'Already have an account?', switchToLoginLink: 'Log in',
        demoHint: 'Demo accounts (password demo1234): admin@spjw.my · teacher@spjw.my · student@spjw.my',
        errFields: 'Please fill in all fields.', errEmail: 'Enter a valid email address.',
        errShort: 'Password must be at least 6 characters.', errMismatch: 'Passwords do not match.',
        errExists: 'This email is already registered.', errBad: 'Incorrect email or password.',
        okWelcome: 'Welcome, ',
        roleLabel: 'I am a',
        loginRequired: 'Log in to access the timetables.',
        errAccess: "You don't have access to that page.",
        logoutFinalTitle: 'Final Confirmation',
        logoutFinalConfirm: 'You will be returned to the home page and need to enter your name again. Continue?',
        logoutNow: 'Logout Now',
        // Navigation & landing
        home: 'Home', admin: 'Admin', teacher: 'Teacher/Lecturer', student: 'Student/Parent',
        hero: 'Timetables that understand Malaysia.',
        herosub: 'Tadika, SK, SMK and universities in one system.',
        pick: 'Institution tier', name: 'Your name',
        f1: 'SMK: Morning and Afternoon sessions with locked recess and Fridays.',
        f2: 'SK: Staggered recess for Tahap 1 and Tahap 2.',
        f3: 'Uni: Lectures, Tutorials and Labs on an hourly grid.',
        f4: 'Friday prayer blackout for Sabah/Sarawak or Peninsular.',
        week: 'Working week', jumaat: 'Friday prayer', option: 'Option', stream: 'Stream',
        science: 'Science', arts: 'Arts',
        avail: 'Unassigned blocks', reset: 'Clear', undo: 'Undo', auto: 'Auto-fill',
        print: 'Print official timetable', periods: 'periods',
        lg_ok: 'Valid', lg_bad: 'Clash', lg_lock: 'Locked',
        lock_rest: 'Recess', lock_assembly: 'Assembly', lock_jumaat: 'Friday Prayer',
        relief: 'Relief Teacher Board', absent: 'Absent teacher', period: 'Period',
        assign: 'Assign', copy: 'Copy for WhatsApp', copied: 'Copied!', clear: 'Clear list',
        swap: 'Class Replacement & Room Swap', kind: 'Type',
        kind_room: 'Room swap', kind_replacement: 'Replacement class', publish: 'Publish notice',
        clash_teacher: 'Clash: teacher is in Class B',
        clash_room: 'Clash: room used by Class B',
        clash_cohort: 'Clash: cohort already has a class',
        clash_lock: 'Slot is locked', clash_out: 'Block exceeds the grid',
        placed: 'Block placed', pickFirst: 'Pick a block first', assigned: 'Relief teacher assigned',
        weekly: 'Full week', today: "Today's timeline", now: 'Now happening', next: 'Up next',
        banner: 'You are covering', reliefTag: 'Relief', load: 'Total load',
        noNotices: 'No notices today',
    },
};


/* ==========================================================================
   4. STATE & STORAGE
   ========================================================================== */

const STATE_KEY = 'sjw:state';
const GRIDS_KEY = 'sjw:grids';

const state = {
    tier: 'smk',
    lang: 'bm',
    week: 'mf',                 // 'mf' = Mon–Fri, 'st' = Sun–Thu
    jumaat: 'sb',               // 'sb' = Sabah/Sarawak, 'sm' = Semenanjung
    stream: 'sn',               // SMK Sesi Pagi stream: 'sn' science, 'sa' arts
    user: '',
    email: '',
    role: '',                   // 'admin' | 'teacher' | 'student' ('' = guest)
    subSelection: {},           // { tier: selected sub key }
    teacherPick: {},            // { tier: selected teacher key }
    reliefList: [],             // Guru Ganti assignments
    notices: [],                // university replacement / room notices
    roomOverrides: {},          // { subjectId: new room }
    reliefCount: { a: 3, b: 5, c: 1, d: 2, e: 4, f: 0, g: 2, h: 1, i: 3 },   // relief given this month
    ...readJSON(STATE_KEY, {}),
};

// Sessions saved before roles existed are treated as logged out
if (!state.role) state.user = '';

/** All saved timetables, keyed by tier / sub / week / stream. */
const grids = readJSON(GRIDS_KEY, {});

const saveState = () => localStorage.setItem(STATE_KEY, JSON.stringify(state));
const saveGrids = () => localStorage.setItem(GRIDS_KEY, JSON.stringify(grids));

/** Translate a key into the current language. */
const t = key => TRANSLATIONS[state.lang][key] || key;

function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(element => {
        element.textContent = t(element.dataset.i18n);
    });
}


/* ==========================================================================
   4b. ACCESS CONTROL
   ==========================================================================
   Which roles may open which page.  Pages not listed here (index, login,
   settings) are public.  Client-side only: it keeps honest users on their own
   pages, but it can be bypassed. In Laravel, enforce this with auth/role
   middleware on the server. */

const PAGE_ACCESS = {
    admin:   ['admin'],
    teacher: ['admin', 'teacher'],
    student: ['admin', 'student'],
    profile: ['admin', 'teacher', 'student'],
};

/** Where each role lands after logging in. */
const ROLE_HOME = {
    admin: 'adminview.html',
    teacher: 'teacherview.html',
    student: 'studentview.html',
};

/** Returns false (and redirects) when the current page is off-limits. */
function enforceAccess() {
    const allowed = PAGE_ACCESS[document.body.dataset.page];

    if (!allowed || allowed.includes(state.role)) return true;

    location.replace(state.role ? 'index.html?denied=1' : 'login.html');
    return false;
}


/* ==========================================================================
   5. CONFIG ACCESSORS
   ========================================================================== */

/** Active configuration: tier + selected sub, with stream filtering applied. */
function getConfig() {
    const tier = TIER_CONFIG[state.tier];
    const selected = state.subSelection[state.tier];
    const key = selected in tier.subs ? selected : Object.keys(tier.subs)[0];
    const config = { ...tier, ...tier.subs[key], key };

    config.subjects = config.subjects.filter(
        subject => !subject.stream || subject.stream === state.stream
    );

    if (state.tier === 'smk' && key === 'pagi') {
        config.cls = 'Tingkatan 4 ' + t(state.stream === 'sn' ? 'science' : 'arts');
    }
    return config;
}

const getDays = () =>
    state.week === 'mf' ? ['Isn', 'Sel', 'Rab', 'Kha', 'Jum'] : ['Aha', 'Isn', 'Sel', 'Rab', 'Kha'];

/** Today's day key, or the first working day when today is a weekend. */
function getToday() {
    const names = ['Aha', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'];
    const today = names[new Date().getDay()];
    return getDays().includes(today) ? today : getDays()[0];
}

const periodUnit = () => (state.tier === 'uni' ? 'hrs' : t('periods'));
const roomOf = subject => state.roomOverrides[subject.id] || subject.room;
const getTitle = config => config.name + (config.label ? ' · ' + config.label : '');
const findSubject = (config, id) => config.subjects.find(subject => subject.id === id);

/** Key identifying the current timetable in `grids`. */
const gridKey = suffix =>
    [state.tier, getConfig().key, state.week, state.tier === 'smk' ? state.stream : '', suffix || ''].join();


/* ==========================================================================
   6. SCHEDULING ENGINE
   ========================================================================== */

/**
 * Split the day into slots of `config.step` minutes, breaking at the recess
 * boundaries so recess always occupies its own slot(s).
 */
function buildSlots(config) {
    const boundaries = config.recess || [];
    const slots = [];
    let cursor = config.start;

    while (cursor < config.end) {
        let next = Math.min(cursor + config.step, config.end);

        boundaries.forEach(boundary => {
            if (boundary > cursor && boundary < next) next = boundary;
        });

        slots.push([cursor, next]);
        cursor = next;
    }
    return slots;
}

/**
 * Return a translation key if this cell is locked (recess, assembly,
 * Friday prayer), otherwise null.
 */
function getLockReason(config, day, index, slot) {
    const [slotStart, slotEnd] = slot;

    if (config.recess && slotStart >= config.recess[0] && slotEnd <= config.recess[1]) {
        return 'lock_rest';
    }
    if (state.tier === 'sk' && day === 'Isn' && index === 0) {
        return 'lock_assembly';
    }
    if (day !== 'Jum') {
        return null;
    }

    // SMK: Pagi ends at 12:00, Petang starts at 2:15 PM on Fridays
    if (state.tier === 'smk') {
        const locked = config.key === 'pagi'
            ? slotStart >= toMinutes(12)
            : slotEnd <= toMinutes(14, 15);
        return locked ? 'lock_jumaat' : null;
    }

    // Other tiers: configurable blackout window
    const [blackoutStart, blackoutEnd] = state.jumaat === 'sb'
        ? [toMinutes(11, 30), toMinutes(14)]
        : [toMinutes(12), toMinutes(14, 30)];

    return slotStart < blackoutEnd && slotEnd > blackoutStart ? 'lock_jumaat' : null;
}

/**
 * Check whether `subject` can start at (dayIndex, startSlot).
 * "Class B" is a sister cohort that shares teachers and rooms, so its real
 * timetable (`otherGrid`) is used to detect teacher and room clashes.
 * Returns null when valid, otherwise { type, who? }.
 */
function findClash(config, grid, days, slots, dayIndex, startSlot, subject, otherGrid) {
    for (let offset = 0; offset < subject.block; offset++) {
        const slotIndex = startSlot + offset;
        const cellKey = `${days[dayIndex]}|${slotIndex}`;

        if (slotIndex >= slots.length) return { type: 'out' };
        if (getLockReason(config, days[dayIndex], slotIndex, slots[slotIndex])) return { type: 'lock' };
        if (grid[cellKey]) return { type: 'cohort' };

        const other = otherGrid && otherGrid[cellKey];
        if (other) {
            const otherSubject = findSubject(config, other.subjectId);

            if (otherSubject.teacher === subject.teacher) {
                return { type: 'teacher', who: TEACHERS[subject.teacher] };
            }
            if (otherSubject.room === subject.room && subject.room !== CLASSROOM) {
                return { type: 'room', who: roomOf(subject) };
            }
        }
    }
    return null;
}

/** Write a subject block into the grid (one entry per covered slot). */
function placeBlock(grid, day, startSlot, subject) {
    for (let offset = 0; offset < subject.block; offset++) {
        grid[`${day}|${startSlot + offset}`] = {
            subjectId: subject.id,
            offset,                 // 0 = first slot of the block
            span: subject.block,
        };
    }
}

/** Remove a block given any of its cells. */
function removeBlock(grid, day, slotIndex) {
    const { offset, span } = grid[`${day}|${slotIndex}`];
    const first = slotIndex - offset;

    for (let i = 0; i < span; i++) delete grid[`${day}|${first + i}`];
}

const countPlaced = (grid, subject) =>
    Object.values(grid).filter(cell => cell.subjectId === subject.id && cell.offset === 0).length;

const remainingPeriods = (grid, subject) =>
    subject.hours - countPlaced(grid, subject) * subject.block;

/**
 * Greedy auto-fill. `fraction` (0–1) is how much of each subject's weekly
 * hours to schedule; `seed` rotates the starting day so cohorts differ.
 */
function autoFill(config, grid, fraction, seed, otherGrid) {
    const days = getDays();
    const slots = buildSlots(config);

    config.subjects.forEach((subject, subjectIndex) => {
        const target = Math.min(
            Math.floor(subject.hours / subject.block),
            Math.ceil((subject.hours * fraction) / subject.block)
        );

        for (let n = countPlaced(grid, subject); n < target; n++) {
            for (let attempt = 0; attempt < days.length * slots.length; attempt++) {
                const dayIndex = (subjectIndex * seed + n * 2 + attempt) % days.length;
                const slotIndex = Math.floor(attempt / days.length);
                const alreadyThatDay = Object.keys(grid).some(
                    key => key.startsWith(days[dayIndex] + '|') && grid[key].subjectId === subject.id
                );

                if (alreadyThatDay) continue;
                if (findClash(config, grid, days, slots, dayIndex, slotIndex, subject, otherGrid)) continue;

                placeBlock(grid, days[dayIndex], slotIndex, subject);
                break;
            }
        }
    });
}

/** Timetable of the sister cohort ("Class B"), generated on demand. */
function getOtherGrid() {
    const key = gridKey('other');

    if (!grids[key]) {
        grids[key] = {};
        autoFill(getConfig(), grids[key], 0.6, 3);
    }
    return grids[key];
}

/** The master timetable shown in all views. */
function getGrid() {
    const key = gridKey();

    if (!grids[key]) {
        grids[key] = {};
        autoFill(getConfig(), grids[key], 0.75, 1, getOtherGrid());
    }
    return grids[key];
}


/* ==========================================================================
   7. RENDERING
   ========================================================================== */

/**
 * Draw a weekly timetable into `container`.
 * options: { grid, teacher }  — `teacher` shows only that teacher's classes.
 */
function renderTimetable(container, options = {}) {
    const config = getConfig();
    const days = getDays();
    const slots = buildSlots(config);
    const grid = options.grid || getGrid();
    let html = '<b class="day-head"></b>' + days.map(day => `<b class="day-head">${day}</b>`).join('');
    let cellNumber = 0;

    container.style.setProperty('--days', days.length);

    slots.forEach((slot, slotIndex) => {
        const row = slotIndex + 2;

        html += `<span class="time-label" style="grid-row:${row}">${formatTime(slot[0])}<small>${formatTime(slot[1])}</small></span>`;

        days.forEach((day, dayIndex) => {
            const position = `grid-column:${dayIndex + 2};grid-row:${row};--i:${cellNumber++}`;
            const lockReason = getLockReason(config, day, slotIndex, slot);
            const entry = grid[`${day}|${slotIndex}`];

            if (lockReason) {
                html += `<div class="cell locked" style="${position}">${t(lockReason)}</div>`;
                return;
            }
            if (!entry) {
                html += `<div class="cell empty" data-day="${day}" data-slot="${slotIndex}" style="${position}"></div>`;
                return;
            }
            if (entry.offset > 0) return;   // covered by a multi-period block

            const subject = findSubject(config, entry.subjectId);
            const spanning = position.replace(/grid-row:\d+/, `grid-row:${row} / span ${entry.span}`);
            const hidden = options.teacher
                && subject.teacher !== options.teacher
                && subject.assistant !== options.teacher;

            if (hidden) {
                html += `<div class="cell" style="${spanning}"></div>`;
                return;
            }

            const assistant = subject.assistant ? ' + ' + TEACHERS[subject.assistant] : '';

            html += `
                <div class="cell block" data-day="${day}" data-slot="${slotIndex}" data-kind="${subject.kind || ''}"
                     style="${spanning};background:${subject.color}">
                    <b>${subject[state.lang]}</b>
                    <small>${roomOf(subject)}<br>${TEACHERS[subject.teacher]}${assistant}</small>
                </div>`;
        });
    });

    container.innerHTML = html;
}

/** Red banner at the top of the page, so a broken page explains itself. */
function showFatalError(message) {
    const bar = document.createElement('div');

    bar.textContent = '⚠ ' + message;
    bar.style.cssText = 'position:sticky;top:0;z-index:999;padding:.7rem 1rem;color:#fff;background:#e5484d;font:600 14px system-ui,sans-serif';
    document.body.prepend(bar);
}

/** Throw a clear message when an HTML file is older than app.js. */
function requireElements(ids) {
    const missing = ids.filter(id => !$(id));

    if (missing.length) {
        throw new Error(`${location.pathname.split('/').pop() || 'this page'} is out of date: missing #${missing.join(', #')}. Upload the latest version of this HTML file.`);
    }
}

function showToast(message, isError = false) {
    const toast = document.createElement('div');

    toast.className = 'toast' + (isError ? ' error' : '');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2400);
}

function renderNav() {
    const links = [
        ['index', 'index.html', 'home'],
        ['admin', 'adminview.html', 'admin'],
        ['teacher', 'teacherview.html', 'teacher'],
        ['student', 'studentview.html', 'student'],
    ].filter(([page]) => !PAGE_ACCESS[page] || PAGE_ACCESS[page].includes(state.role));
    const currentPage = document.body.dataset.page;
    const tierOptions = Object.entries(TIER_CONFIG).map(([key, tier]) => [key, tier.name]);

    $('nav').innerHTML = `
        <b class="logo">⏱ SPJW</b>
        ${links.map(([page, href, key]) =>
            `<a class="${page === currentPage ? 'active' : ''}" href="${href}" data-i18n="${key}"></a>`).join('')}
        <span class="spacer"></span>
        <div class="profile-menu" id="profileMenu">
            <button class="profile-trigger" id="profileBtn" aria-haspopup="true">
                <span class="avatar" id="navAvatar"></span>
                <span id="navUserName"></span> ▾
            </button>
            <div class="dropdown">
                <a href="profile.html" data-i18n="profile"></a>
                <a href="settings.html" data-i18n="settings"></a>
                ${state.user
                    ? '<button class="danger" id="logoutBtn" data-i18n="logout"></button>'
                    : '<a href="login.html" data-i18n="login"></a>'}
            </div>
        </div>
        <select id="tierSelect">${buildOptions(tierOptions)}</select>
        <button class="btn" id="langBtn">${state.lang === 'bm' ? 'EN' : 'BM'}</button>`;

    bindSelect('tierSelect', state.tier, value => {
        state.tier = value;
        saveState();
        refresh();
    });
    $('langBtn').onclick = () => {
        state.lang = state.lang === 'bm' ? 'en' : 'bm';
        saveState();
        refresh();
    };

    /* Profile menu: always visible ("Guest" until a name is saved) */
    $('navUserName').textContent = state.user || t('guest');    // textContent keeps odd characters safe
    $('navAvatar').textContent = state.user ? state.user.charAt(0).toUpperCase() : '👤';

    $('profileBtn').onclick = event => {
        event.stopPropagation();
        const menu = $('profileMenu');
        const willOpen = !menu.classList.contains('open');

        menu.classList.toggle('open', willOpen);
        if (!willOpen) event.currentTarget.blur();          // :focus-within would keep it open
    };
    if (state.user) $('logoutBtn').onclick = showLogoutDialog;

    // Clicking anywhere else closes the menu
    document.onclick = () => {
        const menu = $('profileMenu');
        if (!menu) return;

        menu.classList.remove('open');
        if (menu.contains(document.activeElement)) document.activeElement.blur();
    };
}

/** Clear the saved name and return to the landing page. */
function logout() {
    state.user = '';
    state.email = '';
    state.role = '';
    saveState();
    location.href = 'index.html';
}

/** Two-step logout confirmation: "Are you sure?" then a final "Logout Now". */
function showLogoutDialog() {
    const backdrop = document.createElement('div');

    backdrop.className = 'modal-backdrop open';
    document.body.appendChild(backdrop);

    const onKey = event => { if (event.key === 'Escape') close(); };
    const close = () => {
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
    };

    function renderStep(step) {
        const isFinal = step === 2;

        backdrop.innerHTML = `
            <div class="modal-box">
                <small class="modal-step">${step}/2</small>
                <h3>${t(isFinal ? 'logoutFinalTitle' : 'logoutTitle')}</h3>
                <p>${t(isFinal ? 'logoutFinalConfirm' : 'logoutConfirm')}</p>
                <div class="modal-actions">
                    <button class="btn" id="cancelLogout">${t('cancel')}</button>
                    <button class="btn ${isFinal ? 'danger' : 'primary'}" id="confirmLogout">
                        ${t(isFinal ? 'logoutNow' : 'yesLogout')}
                    </button>
                </div>
            </div>`;

        backdrop.querySelector('#cancelLogout').onclick = close;
        backdrop.querySelector('#confirmLogout').onclick = isFinal ? logout : () => renderStep(2);
    }

    document.addEventListener('keydown', onKey);
    backdrop.onclick = event => { if (event.target === backdrop) close(); };
    renderStep(1);
}

/** Animate a number from 0 up to `target`. */
function countUp(element, target) {
    let value = 0;
    const timer = setInterval(() => {
        value = Math.min(target, value + Math.ceil(target / 20));
        element.textContent = value;
        if (value >= target) clearInterval(timer);
    }, 30);
}

/** 3D tilt on hover for `.tilt` cards. */
function enableTilt() {
    document.querySelectorAll('.tilt').forEach(card => {
        card.onmousemove = event => {
            const box = card.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width - 0.5;
            const y = (event.clientY - box.top) / box.height - 0.5;

            card.style.setProperty('--ry', x * 10 + 'deg');
            card.style.setProperty('--rx', -y * 10 + 'deg');
        };
        card.onmouseleave = () => {
            card.style.setProperty('--rx', '0deg');
            card.style.setProperty('--ry', '0deg');
        };
    });
}


/* ==========================================================================
   8. PAGES
   ========================================================================== */

/* ---------- index.html ---------- */
function initIndexPage() {
    requireElements(['tiers', 'welcomeLine', 'roles']);
    const pages = [['admin', 'adminview.html'], ['teacher', 'teacherview.html'], ['student', 'studentview.html']];

    /* -- Tier launcher -- */
    $('tiers').innerHTML = Object.entries(TIER_CONFIG).map(([key, tier]) =>
        `<button class="tier-btn ${key === state.tier ? 'active' : ''}" data-tier="${key}">${tier.name}</button>`
    ).join('');

    $('tiers').onclick = event => {
        const button = event.target.closest('.tier-btn');
        if (!button) return;

        state.tier = button.dataset.tier;
        saveState();
        refresh();
    };

    /* -- Logged in: only the pages this role may open. Guests: log in / register. -- */
    if (state.user) {
        $('welcomeLine').textContent = t('okWelcome') + state.user;
        $('roles').innerHTML = pages
            .filter(([page]) => PAGE_ACCESS[page].includes(state.role))
            .map(([page, href]) => `<button class="btn primary" data-go="${href}" data-i18n="${page}"></button>`)
            .join('');
    } else {
        $('welcomeLine').textContent = t('loginRequired');
        $('roles').innerHTML = `
            <button class="btn primary" data-go="login.html" data-i18n="login"></button>
            <button class="btn" data-go="login.html?mode=register" data-i18n="tabRegister"></button>`;
    }

    $('roles').onclick = event => {
        const button = event.target.closest('[data-go]');
        if (button) location.href = button.dataset.go;
    };

    if (location.search.includes('denied=1')) showToast(t('errAccess'), true);

    // Cursor spotlight on the hero
    const hero = document.querySelector('.hero');
    hero.onmousemove = event => {
        hero.style.setProperty('--mx', event.offsetX + 'px');
        hero.style.setProperty('--my', event.offsetY + 'px');
    };
}


/* ---------- adminview.html ---------- */
function initAdminPage() {
    const config = getConfig();
    const history = [];                 // snapshots for Undo
    let selectedSubjectId = null;

    renderContextBar(config);

    $('title').textContent = getTitle(config);
    $('printHeader').textContent = `Jadual Waktu Rasmi — ${getTitle(config)} (${config.cls})`;

    /* -- Sidebar: unassigned blocks with remaining counters -- */
    function renderSidebar() {
        const grid = getGrid();

        $('sidebar').innerHTML = config.subjects.map(subject => {
            const remaining = remainingPeriods(grid, subject);
            const active = selectedSubjectId === subject.id ? 'active' : '';
            const disabled = remaining < subject.block ? 'disabled' : '';

            return `
                <button class="chip ${active}" data-subject="${subject.id}" style="background:${subject.color}" ${disabled}>
                    ${subject[state.lang]}
                    <b>${remaining}/${subject.hours} ${periodUnit()}</b>
                </button>`;
        }).join('');
    }

    /* -- Highlight every empty cell as valid (green) or clashing (red) -- */
    function markAvailability() {
        if (!selectedSubjectId) return;

        const subject = findSubject(config, selectedSubjectId);
        const days = getDays();
        const slots = buildSlots(config);
        const grid = getGrid();
        const otherGrid = getOtherGrid();

        document.querySelectorAll('.cell.empty').forEach(cell => {
            const clash = findClash(config, grid, days, slots, days.indexOf(cell.dataset.day),
                                    Number(cell.dataset.slot), subject, otherGrid);
            cell.classList.add(clash ? 'invalid' : 'valid');
        });
    }

    function redraw() {
        renderSidebar();
        renderTimetable($('timetable'));
        markAvailability();
        saveGrids();
    }

    const saveSnapshot = () => history.push(JSON.stringify(getGrid()));

    function undo() {
        if (!history.length) return;
        grids[gridKey()] = JSON.parse(history.pop());
        redraw();
    }

    /* -- Events -- */
    $('sidebar').onclick = event => {
        const chip = event.target.closest('.chip');
        if (!chip) return;

        selectedSubjectId = selectedSubjectId === chip.dataset.subject ? null : chip.dataset.subject;
        redraw();
    };

    $('timetable').onclick = event => {
        const cell = event.target.closest('.cell');
        if (!cell) return;

        const grid = getGrid();
        const day = cell.dataset.day;
        const slotIndex = Number(cell.dataset.slot);

        // Click a placed block: remove it
        if (cell.classList.contains('block')) {
            saveSnapshot();
            removeBlock(grid, day, slotIndex);
            return redraw();
        }
        if (!cell.classList.contains('empty')) return;
        if (!selectedSubjectId) return showToast(t('pickFirst'), true);

        // Click an empty cell: try to place the selected subject
        const subject = findSubject(config, selectedSubjectId);
        const days = getDays();
        const clash = findClash(config, grid, days, buildSlots(config), days.indexOf(day),
                                slotIndex, subject, getOtherGrid());

        if (clash) {
            cell.classList.add('shake');
            const detail = clash.who ? ` (${clash.who})` : '';
            return showToast(t('clash_' + clash.type) + detail, true);
        }

        saveSnapshot();
        placeBlock(grid, day, slotIndex, subject);
        showToast(t('placed'));

        if (remainingPeriods(grid, subject) < subject.block) selectedSubjectId = null;
        redraw();
    };

    $('undoBtn').onclick = undo;
    $('autoBtn').onclick = () => {
        saveSnapshot();
        autoFill(config, getGrid(), 1, 2, getOtherGrid());
        redraw();
    };
    $('resetBtn').onclick = () => {
        saveSnapshot();
        grids[gridKey()] = {};
        redraw();
    };
    $('printBtn').onclick = () => window.print();

    window.onkeydown = event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
            event.preventDefault();
            undo();
        }
    };

    redraw();
    renderReliefPanel(config);
}

/** Context bar: working week, Jumaat window and tier-specific selectors. */
function renderContextBar(config) {
    const hasSubs = Object.keys(config.subs).length > 1;
    const hasStreams = state.tier === 'smk' && config.key === 'pagi';
    const subOptions = Object.entries(config.subs).map(([key, sub]) => [key, sub.label]);

    $('context').innerHTML = `
        <label><span data-i18n="week"></span>
            <select id="weekSelect">${buildOptions([['mf', 'Isnin–Jumaat'], ['st', 'Ahad–Khamis']])}</select></label>

        <label><span data-i18n="jumaat"></span>
            <select id="jumaatSelect">${buildOptions([['sb', '11:30–2:00 (Sabah/Sarawak)'], ['sm', '12:00–2:30 (Semenanjung)']])}</select></label>

        ${hasSubs ? `<label><span data-i18n="option"></span><select id="subSelect">${buildOptions(subOptions)}</select></label>` : ''}

        ${hasStreams ? `<label><span data-i18n="stream"></span><select id="streamSelect">${buildOptions([['sn', t('science')], ['sa', t('arts')]])}</select></label>` : ''}`;

    bindSelect('weekSelect', state.week, value => { state.week = value; saveState(); refresh(); });
    bindSelect('jumaatSelect', state.jumaat, value => { state.jumaat = value; saveState(); refresh(); });

    if (hasSubs) {
        bindSelect('subSelect', config.key, value => {
            state.subSelection[state.tier] = value;
            saveState();
            refresh();
        });
    }
    if (hasStreams) {
        bindSelect('streamSelect', state.stream, value => { state.stream = value; saveState(); refresh(); });
    }
}


/* ---------- teacherview.html ---------- */
function initTeacherPage() {
    const config = getConfig();
    const grid = getGrid();
    const teacherIds = [...new Set(config.subjects.flatMap(
        subject => [subject.teacher, subject.assistant].filter(Boolean)
    ))];
    const saved = state.teacherPick[state.tier];
    const teacherId = teacherIds.includes(saved) ? saved : teacherIds[0];

    $('teacherSelect').innerHTML = buildOptions(teacherIds.map(id => [id, TEACHERS[id]]));
    bindSelect('teacherSelect', teacherId, value => {
        state.teacherPick[state.tier] = value;
        saveState();
        refresh();
    });

    $('title').textContent = getTitle(config);
    $('badge').textContent = config.label || config.name;
    $('printHeader').textContent = `${TEACHERS[teacherId]} — ${getTitle(config)}`;
    $('printBtn').onclick = () => window.print();

    renderTimetable($('timetable'), { grid, teacher: teacherId });

    /* -- Notification banners: relief assignments and room notices -- */
    const messages = state.reliefList
        .filter(item => item.coverBy === teacherId)
        .map(item => `${t('banner')}: ${item.period} · ${item.cls} (${TEACHERS[item.absent]})`);

    state.notices
        .filter(notice => config.subjects.some(
            subject => subject.teacher === teacherId && subject[state.lang] === notice.subject))
        .forEach(notice => messages.push('📢 ' + notice.text));

    $('banners').innerHTML = (messages.length ? messages : [t('noNotices')])
        .map(message => `<div class="banner">🔔 ${message}</div>`).join('');

    /* -- Weekly workload -- */
    const totalPeriods = Object.values(grid)
        .filter(cell => cell.offset === 0)
        .map(cell => ({ cell, subject: findSubject(config, cell.subjectId) }))
        .filter(({ subject }) => subject.teacher === teacherId || subject.assistant === teacherId)
        .reduce((sum, { cell }) => sum + cell.span, 0);

    countUp($('workload'), totalPeriods);
    $('workloadUnit').textContent = `${t('load')} (${state.tier === 'uni' ? 'Jam Kredit' : t('periods')})`;
}


/* ---------- studentview.html ---------- */
function initStudentPage() {
    const config = getConfig();
    const grid = getGrid();
    const days = getDays();
    const slots = buildSlots(config);
    let selectedDay = getToday();

    const badgeText = `${config.name}${config.label ? ' — ' + config.label : ''} (${config.cls})`;
    $('badge').textContent = badgeText;
    $('printHeader').textContent = badgeText;

    /** Flat list of today's classes and breaks, in time order. */
    function buildTimeline(day) {
        const items = [];

        slots.forEach((slot, slotIndex) => {
            const lockReason = getLockReason(config, day, slotIndex, slot);
            const entry = grid[`${day}|${slotIndex}`];

            if (lockReason) {
                items.push({ start: slot[0], end: slot[1], title: t(lockReason), isBreak: true });
            } else if (entry && entry.offset === 0) {
                const subject = findSubject(config, entry.subjectId);
                const lastSlot = slots[Math.min(slotIndex + entry.span, slots.length) - 1];
                const assistant = subject.assistant ? ' + ' + TEACHERS[subject.assistant] : '';

                items.push({
                    start: slot[0],
                    end: lastSlot[1],
                    title: subject[state.lang],
                    detail: `${roomOf(subject)} · ${TEACHERS[subject.teacher]}${assistant}`,
                    color: subject.color,
                    subject,
                    period: formatTime(slot[0]),
                });
            }
        });
        return items;
    }

    function renderDay() {
        $('dayTabs').innerHTML = days.map(day =>
            `<button class="${day === selectedDay ? 'active' : ''}" data-day="${day}">${day}</button>`
        ).join('');

        const items = buildTimeline(selectedDay);
        const now = new Date();
        const nowMinutes = now.getHours() * 60 + now.getMinutes();

        // "Now happening" = first class still running; falls back to the first class of the day
        const running = items.findIndex(item => !item.isBreak && item.end > nowMinutes);
        const currentIndex = running < 0 ? items.findIndex(item => !item.isBreak) : running;
        const nextIndex = items.findIndex((item, index) => index > currentIndex && !item.isBreak);

        $('timeline').innerHTML = `<h3 data-i18n="today"></h3>` + items.map((item, index) => {
            const relief = item.subject && state.reliefList.find(entry =>
                entry.absent === item.subject.teacher && entry.period === item.period && entry.day === selectedDay);

            const classes = ['item',
                index === currentIndex && !item.isBreak ? 'now' : '',
                relief ? 'relief' : '',
                item.isBreak ? 'break' : ''].join(' ');

            const tags = (index === currentIndex && !item.isBreak ? `<span class="tag">${t('now')}</span>` : '')
                + (index === nextIndex ? `<span class="tag">${t('next')}</span>` : '')
                + (relief ? `<span class="tag">${t('reliefTag')}: ${TEACHERS[relief.coverBy]}</span>` : '');

            return `
                <div class="${classes}" style="--i:${index};background:${item.color || ''}">
                    ${tags}
                    <b>${item.title}</b>
                    <small>${formatTime(item.start)}–${formatTime(item.end)}${item.detail ? ' · ' + item.detail : ''}</small>
                </div>`;
        }).join('');

        applyTranslations();
    }

    $('dayTabs').onclick = event => {
        if (!event.target.dataset.day) return;
        selectedDay = event.target.dataset.day;
        renderDay();
    };

    $('weekBtn').onclick = () => {
        $('weekCard').hidden = !$('weekCard').hidden;
        renderTimetable($('timetable'), { grid });
    };

    $('printBtn').onclick = () => {
        $('weekCard').hidden = false;
        renderTimetable($('timetable'), { grid });
        window.print();
    };

    renderDay();
}


/* ---------- login.html ---------- */
const ACCOUNTS_KEY = 'sjw:accounts';
const DEMO_ACCOUNTS = [
    { email: 'admin@spjw.my',   name: 'Pn. Pentadbir', role: 'admin',   password: 'demo1234' },
    { email: 'teacher@spjw.my', name: 'Cikgu Demo',    role: 'teacher', password: 'demo1234' },
    { email: 'student@spjw.my', name: 'Pelajar Demo',  role: 'student', password: 'demo1234' },
];

/**
 * DEMO ONLY: accounts live in this browser's localStorage, so this is not real
 * security. In Laravel, replace it with the framework's auth (hashed passwords
 * in the database, sessions, CSRF).
 */
async function hashPassword(text) {
    if (window.crypto && window.crypto.subtle) {
        const bytes = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    }
    return [...text].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7).toString(16);
}

function initLoginPage() {
    requireElements(['authForm', 'tabLogin', 'tabRegister', 'nameGroup', 'roleGroup', 'role', 'confirmGroup', 'submitBtn']);
    let mode = 'login';                                         // 'login' | 'register'
    const getAccounts = () => readJSON(ACCOUNTS_KEY, []);
    const isEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

    function showAlert(message, type = 'error') {
        $('alertBox').textContent = message;
        $('alertBox').className = 'alert ' + type;
    }

    function setMode(newMode) {
        const isRegister = newMode === 'register';

        mode = newMode;
        $('tabLogin').classList.toggle('active', !isRegister);
        $('tabRegister').classList.toggle('active', isRegister);
        $('nameGroup').classList.toggle('hidden', !isRegister);
        $('confirmGroup').classList.toggle('hidden', !isRegister);
        $('roleGroup').classList.toggle('hidden', !isRegister);

        $('formTitle').textContent = t(isRegister ? 'joinTitle' : 'welcome');
        $('formSubtitle').textContent = t(isRegister ? 'joinSub' : 'welcomeSub');
        $('submitBtn').textContent = t(isRegister ? 'submitRegister' : 'submitLogin');
        $('switchPrompt').textContent = t(isRegister ? 'switchToLoginPrompt' : 'switchToRegisterPrompt');
        $('switchLink').textContent = t(isRegister ? 'switchToLoginLink' : 'switchToRegisterLink');
        $('password').autocomplete = isRegister ? 'new-password' : 'current-password';
        $('alertBox').className = 'alert hidden';
    }

    /** Save the session name, show a welcome message, then go to the launcher. */
    function finishLogin(name, email, role) {
        state.user = name;
        state.email = email;
        state.role = role;
        saveState();
        renderNav();
        applyTranslations();
        showAlert(t('okWelcome') + name, 'success');
        setTimeout(() => { location.href = ROLE_HOME[role]; }, 700);
    }

    async function handleSubmit(event) {
        event.preventDefault();
        $('alertBox').className = 'alert hidden';

        const email = $('email').value.trim().toLowerCase();
        const password = $('password').value;

        if (!email || !password) return showAlert(t('errFields'));
        if (!isEmail(email)) return showAlert(t('errEmail'));

        $('submitBtn').disabled = true;
        try {
            if (mode === 'register') await register(email, password);
            else await login(email, password);
        } finally {
            $('submitBtn').disabled = false;
        }
    }

    async function register(email, password) {
        const name = $('fullName').value.trim();

        const role = $('role').value;

        if (!name || !['teacher', 'student'].includes(role)) return showAlert(t('errFields'));   // admins are never self-registered
        if (password.length < 6) return showAlert(t('errShort'));
        if (password !== $('confirmPassword').value) return showAlert(t('errMismatch'));

        const taken = DEMO_ACCOUNTS.some(demo => demo.email === email) || getAccounts().some(account => account.email === email);
        if (taken) return showAlert(t('errExists'));

        const account = { email, name, role, hash: await hashPassword(password) };   // never store the plain password
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...getAccounts(), account]));
        finishLogin(name, email, role);
    }

    async function login(email, password) {
        let match = null;

        const demo = DEMO_ACCOUNTS.find(account => account.email === email && account.password === password);

        if (demo) {
            match = demo;
        } else {
            const saved = getAccounts().find(account => account.email === email);
            if (saved && saved.hash === await hashPassword(password)) match = saved;
        }

        if (!match) return showAlert(t('errBad'));
        finishLogin(match.name, email, match.role);
    }

    /* -- Events -- */
    $('tabLogin').onclick = () => setMode('login');
    $('tabRegister').onclick = () => setMode('register');
    $('switchLink').onclick = event => {
        event.preventDefault();
        setMode(mode === 'login' ? 'register' : 'login');
    };
    $('togglePassword').onclick = () => {
        const wasHidden = $('password').type === 'password';

        $('password').type = wasHidden ? 'text' : 'password';
        $('togglePassword').textContent = t(wasHidden ? 'hide' : 'show');
    };
    $('authForm').onsubmit = handleSubmit;

    $('role').innerHTML = buildOptions([['teacher', t('teacher')], ['student', t('student')]]);
    $('togglePassword').textContent = t('show');
    setMode(new URLSearchParams(location.search).get('mode') === 'register' ? 'register' : 'login');
}


/* ---------- profile.html ---------- */
function initProfilePage() {
    requireElements(['profileInput', 'profileInfo', 'saveProfileBtn', 'profileLogoutBtn']);
    const save = () => {
        const name = $('profileInput').value.trim();

        if (!name) return showToast(t('errFields'), true);

        state.user = name;
        saveState();
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(
            readJSON(ACCOUNTS_KEY, []).map(account => account.email === state.email ? { ...account, name } : account)
        ));
        renderNav();                // refresh the name / avatar in the nav
        applyTranslations();
        showToast(t('saved'));
    };

    $('profileInput').value = state.user;
    $('profileInfo').textContent = `${state.email} · ${t(state.role)}`;
    $('profileInput').onkeydown = event => { if (event.key === 'Enter') save(); };
    $('saveProfileBtn').onclick = save;
    $('profileLogoutBtn').onclick = showLogoutDialog;
}


/* ---------- settings.html ---------- */
function initSettingsPage() {
    $('settingTier').innerHTML = buildOptions(
        Object.entries(TIER_CONFIG).map(([key, tier]) => [key, tier.name])
    );

    bindSelect('settingTier', state.tier, value => { state.tier = value; saveState(); refresh(); });
    bindSelect('settingLang', state.lang, value => { state.lang = value; saveState(); refresh(); });
}


/* ==========================================================================
   9. RELIEF / REPLACEMENT PANEL  (admin page, bottom)
   ========================================================================== */

function renderReliefPanel(config) {
    if (state.tier === 'uni') renderUniversityNotices(config);
    else renderSchoolRelief(config);
}

/** Jadual Guru Ganti: pick an absent teacher + period, assign a free teacher. */
function renderSchoolRelief(config) {
    const slots = buildSlots(config);
    const grid = getGrid();
    const today = getToday();
    const teacherIds = [...new Set(config.subjects.map(subject => subject.teacher))];
    const periodIndexes = slots.map((slot, index) => index)
        .filter(index => !getLockReason(config, today, index, slots[index]));

    $('relief').innerHTML = `
        <h3 data-i18n="relief"></h3>

        <div class="row">
            <label><span data-i18n="absent"></span>
                <select id="absentSelect">${buildOptions(teacherIds.map(id => [id, TEACHERS[id]]))}</select></label>
            <label><span data-i18n="period"></span>
                <select id="periodSelect">${buildOptions(periodIndexes.map(index => [index, formatTime(slots[index][0])]))}</select></label>
        </div>

        <div id="freeTeachers"></div>

        <div class="row">
            <button class="btn primary" id="copyBtn" data-i18n="copy"></button>
            <button class="btn" id="clearBtn" data-i18n="clear"></button>
        </div>`;

    /** A teacher is busy if they teach in that slot or already cover it. */
    const isBusy = (teacherId, slotIndex) =>
        config.subjects.some(subject =>
            (subject.teacher === teacherId || subject.assistant === teacherId)
            && grid[`${today}|${slotIndex}`]?.subjectId === subject.id)
        || state.reliefList.some(item =>
            item.coverBy === teacherId && item.period === formatTime(slots[slotIndex][0]));

    /** Free teachers, ranked by fewest relief periods this month. */
    function renderFreeTeachers() {
        const absent = $('absentSelect').value;
        const slotIndex = Number($('periodSelect').value);

        const free = teacherIds
            .filter(id => id !== absent && !isBusy(id, slotIndex))
            .sort((a, b) => state.reliefCount[a] - state.reliefCount[b]);

        $('freeTeachers').innerHTML = free.map((id, rank) => `
            <div class="list-row">
                <em>#${rank + 1}</em>
                <span>${TEACHERS[id]}</span>
                <small>${state.reliefCount[id]}× / bln</small>
                <button class="btn" data-teacher="${id}" data-i18n="assign"></button>
            </div>`).join('');

        applyTranslations();
    }

    $('absentSelect').onchange = renderFreeTeachers;
    $('periodSelect').onchange = renderFreeTeachers;

    $('freeTeachers').onclick = event => {
        const teacherId = event.target.dataset.teacher;
        if (!teacherId) return;

        state.reliefList.push({
            absent: $('absentSelect').value,
            coverBy: teacherId,
            period: formatTime(slots[Number($('periodSelect').value)][0]),
            cls: config.cls,
            day: today,
        });
        state.reliefCount[teacherId]++;
        saveState();
        renderFreeTeachers();
        showToast(t('assigned'));
    };

    $('clearBtn').onclick = () => {
        state.reliefList = [];
        saveState();
        renderFreeTeachers();
    };

    /* WhatsApp summary */
    $('copyBtn').onclick = () => {
        const lines = state.reliefList.length
            ? state.reliefList.map(item =>
                `⏰ ${item.period} · ${item.cls}\n${TEACHERS[item.absent]} tidak hadir → ✅ ${TEACHERS[item.coverBy]}`)
            : [`${TEACHERS[$('absentSelect').value]} tidak hadir`];
        const text = `📋 *JADUAL GURU GANTI* (${today})\n` + lines.join('\n');

        const copied = navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject();
        copied.then(() => showToast(t('copied'))).catch(() => prompt('Copy:', text));
    };

    renderFreeTeachers();
}

/** University: class replacement and room relocation notices. */
function renderUniversityNotices(config) {
    const slots = buildSlots(config);
    const rooms = ['Dewan Kuliah B', 'Makmal Komputer 3', 'Bilik Tutorial 2'];

    $('relief').innerHTML = `
        <h3 data-i18n="swap"></h3>

        <div class="row">
            <label><span data-i18n="kind"></span>
                <select id="kindSelect">${buildOptions([['room', t('kind_room')], ['replacement', t('kind_replacement')]])}</select></label>
            <select id="subjectSelect">${buildOptions(config.subjects.map(subject => [subject.id, subject[state.lang]]))}</select>
            <select id="roomSelect">${buildOptions(rooms.map(room => [room, room]))}</select>
            <select id="daySelect">${buildOptions(getDays().map(day => [day, day]))}</select>
            <select id="timeSelect">${buildOptions(slots.map(slot => [formatTime(slot[0]), formatTime(slot[0])]))}</select>
            <button class="btn primary" id="publishBtn" data-i18n="publish"></button>
        </div>

        <div id="noticeList"></div>`;

    const renderList = () => {
        $('noticeList').innerHTML = state.notices.map((notice, index) => `
            <div class="list-row">
                <span>📢 ${notice.text}</span>
                <button class="btn" data-remove="${index}">✕</button>
            </div>`).join('');
    };

    $('publishBtn').onclick = () => {
        const subject = findSubject(config, $('subjectSelect').value);
        const room = $('roomSelect').value;
        const isReplacement = $('kindSelect').value === 'replacement';

        if (!isReplacement) state.roomOverrides[subject.id] = room;

        state.notices.push({
            subjectId: subject.id,
            subject: subject[state.lang],
            text: isReplacement
                ? `${subject[state.lang]}: ${t('kind_replacement')} ${$('daySelect').value} ${$('timeSelect').value} → ${room}`
                : `${subject[state.lang]}: ${subject.room} → ${room}`,
        });
        saveState();
        showToast(t('assigned'));
        refresh();
    };

    $('noticeList').onclick = event => {
        const index = event.target.dataset.remove;
        if (index === undefined) return;

        const [removed] = state.notices.splice(index, 1);
        delete state.roomOverrides[removed.subjectId];
        saveState();
        refresh();
    };

    renderList();
}


/* ==========================================================================
   10. BOOT
   ========================================================================== */

const PAGES = {
    index: initIndexPage,
    admin: initAdminPage,
    teacher: initTeacherPage,
    student: initStudentPage,
    profile: initProfilePage,
    settings: initSettingsPage,
    login: initLoginPage,
};

/** Apply the theme for the active tier / session, then build the page. */
function boot() {
    if (!enforceAccess()) return;

    const config = getConfig();
    const theme = state.tier === 'smk' ? config.key : state.tier;
    const switching = document.body.classList.contains('switching');

    document.body.className = (switching ? 'switching ' : '') + 'th-' + theme;

    renderNav();
    try {
        PAGES[document.body.dataset.page]();
    } catch (error) {
        console.error(error);
        showFatalError(error.message);
    }
    applyTranslations();
    enableTilt();
}

/** Re-render in place with a short fade (used when tier / language / options change). */
function refresh() {
    document.body.classList.remove('switching');
    void document.body.offsetWidth;                 // restart the CSS animation
    document.body.classList.add('switching');
    boot();
}

window.addEventListener('error', event => showFatalError(event.message));
boot();
