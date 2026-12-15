/* ==========================================================================
   Sistem Pengurusan Jadual Waktu — app.js

   1.  Helpers
   2.  Data            (teachers, subjects, TIER_CONFIG)
   3.  Translations    (BM / EN)
   4.  State & storage
   5.  Config accessors
   6.  Scheduling engine  (slots, locked cells, clash detection, auto-fill)
   7.  Rendering          (timetable grid, navigation, toast)
   8.  Pages              (sign-in, admin, teacher, student)
   8b. Access & requests  (roles, login, change requests, admin panels)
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
        // Navigation & landing
        home: 'Utama', admin: 'Admin', teacher: 'Guru/Pensyarah', student: 'Pelajar/Ibu Bapa',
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
        home: 'Home', admin: 'Admin', teacher: 'Teacher/Lecturer', student: 'Student/Parent',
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


/* ---------- Sign-in, requests and settings ---------- */
Object.assign(TRANSLATIONS.bm, {
    brand_tag: 'Portal akademik & kakitangan',
    brand_sub: 'Sistem jadual waktu pintar',
    brand_note: 'Urus sesi, elak pertembungan guru dan bilik, serta cetak jadual di satu tempat.',
    welcome: 'Selamat kembali',
    welcome_sub: 'Log masuk untuk membuka jadual anda.',
    login: 'Log masuk', register: 'Daftar', fullname: 'Nama penuh',
    id_label: 'E-mel atau ID', id_ph: 'nama@institusi.edu atau ID',
    pw: 'Kata laluan', pw_ph: 'Masukkan kata laluan', pw_ph_new: 'Sekurang-kurangnya 6 aksara',
    show: 'Tunjuk', hide: 'Sembunyi', open: 'Buka jadual', create: 'Cipta akaun', logout: 'Log keluar',
    err_login: 'E-mel/ID atau kata laluan tidak betul.',
    err_pending: 'Akaun anda menunggu kelulusan admin.',
    err_short: 'Kata laluan mesti sekurang-kurangnya 6 aksara.',
    err_exists: 'Akaun ini sudah wujud. Sila log masuk.',
    err_unlisted: 'E-mel/ID ini tiada dalam senarai. Minta admin menambahnya.',
    err_fields: 'Isi e-mel/ID dan nama.',
    ok_pending: 'Akaun dicipta. Admin perlu meluluskannya sebelum anda boleh log masuk.',
    tab_board: 'Jadual', tab_requests: 'Permintaan', tab_people: 'Pengguna & tetapan',
    req_title: 'Permintaan tukar jadual', req_none: 'Tiada permintaan lagi.',
    approve: 'Lulus', reject: 'Tolak',
    st_pending: 'Menunggu', st_approved: 'Diluluskan', st_rejected: 'Ditolak', st_invited: 'Dijemput', st_active: 'Aktif',
    req_approved: 'Permintaan diluluskan. Jadual dikemas kini.',
    req_rejected: 'Permintaan ditolak.',
    err_gone: 'Kelas asal sudah tiada dalam jadual.',
    err_context: 'Buka jadual yang sama (jenis, pilihan, minggu) dahulu.',
    rq_title: 'Mohon tukar jadual', rq_class: 'Kelas yang ditukar',
    rq_day: 'Hari dipilih', rq_time: 'Masa dipilih', rq_reason: 'Sebab',
    rq_reason_ph: 'Contoh: mesyuarat jabatan pada waktu ini',
    rq_send: 'Hantar permintaan', rq_sent: 'Permintaan dihantar.', rq_mine: 'Permintaan saya',
    rq_same: 'Pilih slot yang berbeza.', rq_noclass: 'Anda tiada kelas dalam jadual ini.',
    rq_need_reason: 'Sila isi sebab.',
    ppl_title: 'Pengguna', set_title: 'Tetapan sistem', set_tier: 'Jenis institusi',
    set_self: 'Benarkan pendaftaran sendiri', set_domain: 'Tetapkan peranan ikut domain e-mel',
    set_dom_student: 'Domain pelajar', set_dom_teacher: 'Domain guru', saved: 'Disimpan.',
    add: 'Tambah', remove: 'Buang', role: 'Peranan', teacher_acc: 'Guru dalam jadual',
    err_dup: 'Pengguna ini sudah ada.', err_nokey: 'Pilih guru dalam jadual untuk akaun ini dahulu.',
});

Object.assign(TRANSLATIONS.en, {
    brand_tag: 'Academic & staff portal',
    brand_sub: 'Smart timetable system',
    brand_note: 'Manage sessions, prevent teacher and room clashes, and print schedules in one place.',
    welcome: 'Welcome back',
    welcome_sub: 'Sign in to open your timetable.',
    login: 'Log in', register: 'Register', fullname: 'Full name',
    id_label: 'Email or ID', id_ph: 'name@institution.edu or ID',
    pw: 'Password', pw_ph: 'Enter your password', pw_ph_new: 'At least 6 characters',
    show: 'Show', hide: 'Hide', open: 'Open timetable', create: 'Create account', logout: 'Log out',
    err_login: 'Email/ID or password is incorrect.',
    err_pending: 'Your account is waiting for admin approval.',
    err_short: 'Password must be at least 6 characters.',
    err_exists: 'This account already exists. Please log in.',
    err_unlisted: 'This email/ID is not on the list. Ask your admin to add it.',
    err_fields: 'Enter an email/ID and a name.',
    ok_pending: 'Account created. An admin must approve it before you can log in.',
    tab_board: 'Timetable', tab_requests: 'Requests', tab_people: 'People & settings',
    req_title: 'Timetable change requests', req_none: 'No requests yet.',
    approve: 'Approve', reject: 'Reject',
    st_pending: 'Pending', st_approved: 'Approved', st_rejected: 'Rejected', st_invited: 'Invited', st_active: 'Active',
    req_approved: 'Request approved. Timetable updated.',
    req_rejected: 'Request rejected.',
    err_gone: 'The original class is no longer on the timetable.',
    err_context: 'Open the matching timetable (type, option, week) first.',
    rq_title: 'Request a timetable change', rq_class: 'Class to move',
    rq_day: 'Preferred day', rq_time: 'Preferred time', rq_reason: 'Reason',
    rq_reason_ph: 'e.g. Department meeting at this time',
    rq_send: 'Send request', rq_sent: 'Request sent.', rq_mine: 'My requests',
    rq_same: 'Pick a different slot.', rq_noclass: 'You have no classes on this timetable.',
    rq_need_reason: 'Please give a reason.',
    ppl_title: 'People', set_title: 'System settings', set_tier: 'Institution type',
    set_self: 'Allow self-registration', set_domain: 'Assign roles by email domain',
    set_dom_student: 'Student domain', set_dom_teacher: 'Teacher domain', saved: 'Saved.',
    add: 'Add', remove: 'Remove', role: 'Role', teacher_acc: 'Teacher in timetable',
    err_dup: 'This person already exists.', err_nokey: 'Pick the teacher in the timetable for this account first.',
});


/* ==========================================================================
   4. STATE & STORAGE
   ========================================================================== */

const STATE_KEY = 'sjw:state';
const GRIDS_KEY = 'sjw:grids';

const state = {
    tier: 'smk',                // set once by the admin (People & settings)
    lang: 'bm',
    week: 'mf',                 // 'mf' = Mon–Fri, 'st' = Sun–Thu
    jumaat: 'sb',               // 'sb' = Sabah/Sarawak, 'sm' = Semenanjung
    stream: 'sn',               // SMK Sesi Pagi stream: 'sn' science, 'sa' arts
    subSelection: {},           // { tier: selected sub key }
    reliefList: [],             // Guru Ganti assignments
    notices: [],                // university replacement / room notices
    roomOverrides: {},          // { subjectId: new room }
    reliefCount: { a: 3, b: 5, c: 1, d: 2, e: 4, f: 0, g: 2, h: 1, i: 3 },   // relief given this month

    session: '',                // id of the signed-in user
    users: [],                  // { id, name, role, teacherKey?, password?, status }
    requests: [],               // teacher change requests
    selfRegister: true,         // allow the Register tab
    domains: { on: false, student: 'student.institution.edu', teacher: 'institution.edu' },
    adminTab: 'board',
    ...readJSON(STATE_KEY, {}),
};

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
    document.querySelectorAll('[data-i18n-ph]').forEach(element => {
        element.placeholder = t(element.dataset.i18nPh);
    });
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

function showToast(message, isError = false) {
    const toast = document.createElement('div');

    toast.className = 'toast' + (isError ? ' error' : '');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2400);
}

function renderNav() {
    const user = currentUser();

    $('nav').innerHTML = `
        <b class="logo">${APP_NAME}</b>
        <span class="spacer"></span>
        <span class="badge">${esc(user.name)}</span>
        <button class="btn" id="langBtn"></button>
        <button class="btn" id="logoutBtn" data-i18n="logout"></button>`;

    bindLangButton();
    $('logoutBtn').onclick = () => {
        state.session = '';
        saveState();
        location.href = 'index.html';
    };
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


/* ==========================================================================
   8. PAGES
   ========================================================================== */

/* ---------- index.html: sign in / register (role comes from the account) ---------- */
function initIndexPage() {
    const user = currentUser();
    if (user) return location.replace(ROLE_HOME[user.role]);

    let mode = 'login';

    function showMessage(text, isError = true) {
        $('authMsg').textContent = text;
        $('authMsg').className = 'msg' + (isError ? ' error' : '');
        $('authMsg').hidden = false;
    }

    function setMode(next) {
        mode = next;
        document.querySelectorAll('[data-mode]').forEach(button =>
            button.classList.toggle('active', button.dataset.mode === mode));
        $('nameField').hidden = mode === 'login';
        $('submitBtn').dataset.i18n = mode === 'login' ? 'open' : 'create';
        $('password').dataset.i18nPh = mode === 'login' ? 'pw_ph' : 'pw_ph_new';
        $('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
        $('authMsg').hidden = true;
        applyTranslations();
    }

    bindLangButton();
    $('modeTabs').hidden = !state.selfRegister;
    $('modeTabs').onclick = event => {
        const button = event.target.closest('[data-mode]');
        if (button) setMode(button.dataset.mode);
    };

    $('pwToggle').onclick = () => {
        const hidden = $('password').type === 'password';
        $('password').type = hidden ? 'text' : 'password';
        $('pwToggle').dataset.i18n = hidden ? 'hide' : 'show';
        applyTranslations();
    };

    $('authForm').onsubmit = event => {
        event.preventDefault();

        const result = mode === 'login'
            ? logIn($('loginId').value, $('password').value)
            : register($('loginId').value, $('fullName').value.trim(), $('password').value);

        if (result.error) return showMessage(t(result.error));
        if (result.user.status === 'pending') {
            setMode('login');
            return showMessage(t('ok_pending'), false);
        }

        state.session = result.user.id;
        saveState();
        location.href = ROLE_HOME[result.user.role];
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
    const user = currentUser();
    const teacherId = user.teacherKey || '';
    const config = getConfig();
    const grid = getGrid();
    const days = getDays();
    const slots = buildSlots(config);
    const periodLabel = (day, slot) => `${day} ${formatTime(slots[slot][0])}`;

    $('title').textContent = getTitle(config);
    $('badge').textContent = config.label || config.name;
    $('printHeader').textContent = `${TEACHERS[teacherId] || user.name} — ${getTitle(config)}`;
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
        .map(message => `<div class="banner">${esc(message)}</div>`).join('');

    /* -- Weekly workload -- */
    const totalPeriods = Object.values(grid)
        .filter(cell => cell.offset === 0)
        .map(cell => ({ cell, subject: findSubject(config, cell.subjectId) }))
        .filter(({ subject }) => subject.teacher === teacherId || subject.assistant === teacherId)
        .reduce((sum, { cell }) => sum + cell.span, 0);

    countUp($('workload'), totalPeriods);
    $('workloadUnit').textContent = `${t('load')} (${state.tier === 'uni' ? 'Jam Kredit' : t('periods')})`;

    /* -- Change request form -- */
    const mine = Object.entries(grid)
        .filter(([, cell]) => cell.offset === 0)
        .map(([key, cell]) => {
            const [day, slot] = key.split('|');
            return { day, slot: Number(slot), subject: findSubject(config, cell.subjectId) };
        })
        .filter(({ subject }) => subject.teacher === teacherId)
        .sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.slot - b.slot);

    if (!mine.length) {
        $('requestForm').innerHTML = `<p class="muted">${t('rq_noclass')}</p>`;
    } else {
        $('requestForm').innerHTML = `
            <div class="row">
                <label><span data-i18n="rq_class"></span>
                    <select id="reqClass">${buildOptions(mine.map(item =>
                        [`${item.day}|${item.slot}`, `${item.subject[state.lang]} · ${periodLabel(item.day, item.slot)}`]))}</select></label>
                <label><span data-i18n="rq_day"></span>
                    <select id="reqDay">${buildOptions(days.map(day => [day, day]))}</select></label>
                <label><span data-i18n="rq_time"></span><select id="reqSlot"></select></label>
            </div>
            <div class="row">
                <label class="grow"><span data-i18n="rq_reason"></span>
                    <textarea id="reqReason" rows="2" data-i18n-ph="rq_reason_ph"></textarea></label>
                <button class="btn primary" id="reqSend" data-i18n="rq_send"></button>
            </div>`;

        /** Only offer times that are not locked (recess, assembly, Friday prayer) on that day. */
        const fillTimes = () => {
            const day = $('reqDay').value;
            $('reqSlot').innerHTML = buildOptions(slots
                .map((slot, index) => [index, formatTime(slot[0])])
                .filter(([index]) => !getLockReason(config, day, index, slots[index])));
        };

        $('reqDay').onchange = fillTimes;
        fillTimes();

        $('reqSend').onclick = () => {
            const [fromDay, fromSlot] = $('reqClass').value.split('|');
            const item = mine.find(entry => entry.day === fromDay && entry.slot === Number(fromSlot));
            const toDay = $('reqDay').value;
            const toSlot = Number($('reqSlot').value);
            const reason = $('reqReason').value.trim();

            if (toDay === fromDay && toSlot === item.slot) return showToast(t('rq_same'), true);
            if (!reason) return showToast(t('rq_need_reason'), true);

            state.requests.push({
                id: Date.now(),
                teacher: teacherId,
                subjectId: item.subject.id,
                label: item.subject[state.lang],
                fromDay, fromSlot: item.slot, toDay, toSlot,
                text: `${periodLabel(fromDay, item.slot)} → ${periodLabel(toDay, toSlot)}`,
                reason,
                status: 'pending',
                gk: gridKey(),
            });
            saveState();
            showToast(t('rq_sent'));
            refresh();
        };
    }

    /* -- My requests -- */
    const own = state.requests.filter(request => request.teacher === teacherId).reverse();

    $('myRequests').innerHTML = own.length
        ? own.map(request => `
            <div class="list-row">
                <span><b>${esc(request.label)}</b><br><small>${esc(request.text)}</small></span>
                <span class="status ${request.status}" data-i18n="st_${request.status}"></span>
            </div>`).join('')
        : `<p class="muted">${t('req_none')}</p>`;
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
   9b. ACCESS & REQUESTS
   The role belongs to the account; nobody picks it. This is a front-end
   prototype: accounts live in localStorage with plain-text passwords.
   In Laravel use the users table, hashed passwords and gates/policies.
   ========================================================================== */

const APP_NAME = 'ChronoGrid';

const ROLE_HOME = {
    admin: 'adminview.html',
    teacher: 'teacherview.html',
    student: 'studentview.html',
};

/** Escape text before it goes into innerHTML. */
const esc = text => String(text ?? '').replace(/[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

const normId = value => String(value).trim().toLowerCase();
const currentUser = () => state.users.find(user => user.id === state.session);

/** First run: one admin (created at setup) plus a demo teacher and student. */
function seedUsers() {
    if (state.users.length) return;

    state.users = [
        { id: 'admin@institution.edu', name: 'Admin', role: 'admin', password: 'admin123', status: 'active' },
        { id: 'aminah@institution.edu', name: TEACHERS.a, role: 'teacher', teacherKey: 'a', password: 'teacher123', status: 'active' },
        { id: 'student@institution.edu', name: 'Pelajar Contoh', role: 'student', password: 'student123', status: 'active' },
    ];
    saveState();
}

/** Keep each role on its own page. Returns false when it redirects. */
function guard(page) {
    if (page === 'index') return true;

    const user = currentUser();
    if (user && user.role === page) return true;

    location.replace(user ? ROLE_HOME[user.role] : 'index.html');
    return false;
}

function bindLangButton() {
    $('langBtn').textContent = state.lang === 'bm' ? 'EN' : 'BM';
    $('langBtn').onclick = () => {
        state.lang = state.lang === 'bm' ? 'en' : 'bm';
        saveState();
        refresh();
    };
}

function logIn(id, password) {
    const user = state.users.find(entry => entry.id === normId(id));

    if (!user || !user.password || user.password !== password) return { error: 'err_login' };
    if (user.status === 'pending') return { error: 'err_pending' };
    return { user };
}

/**
 * Register. The email/ID must already be on the admin's list, or match an
 * enabled domain rule. Admins can never be created this way; teachers who
 * join through a domain rule wait for approval.
 */
function register(id, name, password) {
    id = normId(id);

    if (!id || !name) return { error: 'err_fields' };
    if (password.length < 6) return { error: 'err_short' };

    let user = state.users.find(entry => entry.id === id);

    if (user) {
        if (user.password) return { error: 'err_exists' };
        user.password = password;                       // listed by the admin
        user.name = name;
    } else {
        const domain = id.split('@')[1];
        const rule = state.domains.on && (
            domain === state.domains.student ? 'student'
            : domain === state.domains.teacher ? 'teacher' : '');

        if (!rule) return { error: 'err_unlisted' };

        user = { id, name, role: rule, password, status: rule === 'teacher' ? 'pending' : 'active' };
        state.users.push(user);
    }
    saveState();
    return { user };
}

/** Move an approved request into the live timetable (checks clashes first). */
function applyRequest(request) {
    const config = getConfig();
    const grid = getGrid();
    const days = getDays();
    const subject = findSubject(config, request.subjectId);
    const original = grid[`${request.fromDay}|${request.fromSlot}`];

    if (!subject || !original || original.subjectId !== request.subjectId || original.offset !== 0) {
        return { error: 'err_gone' };
    }

    const backup = JSON.stringify(grid);

    removeBlock(grid, request.fromDay, request.fromSlot);

    const clash = findClash(config, grid, days, buildSlots(config), days.indexOf(request.toDay),
                            request.toSlot, subject, getOtherGrid());

    if (clash) {
        grids[gridKey()] = JSON.parse(backup);          // put it back
        return { error: 'clash_' + clash.type, who: clash.who };
    }

    placeBlock(grid, request.toDay, request.toSlot, subject);
    saveGrids();
    return {};
}


/* ---------- Admin: screen, tabs, requests, people ---------- */
const ADMIN_TABS = ['board', 'requests', 'people'];

function initAdminScreen() {
    initAdminPage();
    initAdminTabs();
    renderRequests();
    initPeoplePanel();
}

function initAdminTabs() {
    const counts = {
        requests: state.requests.filter(request => request.status === 'pending').length,
        people: state.users.filter(user => user.status === 'pending').length,
    };

    $('adminTabs').innerHTML = ADMIN_TABS.map(tab => `
        <button class="${tab === state.adminTab ? 'active' : ''}" data-tab="${tab}">
            <span data-i18n="tab_${tab}"></span>${counts[tab] ? `<i class="dot">${counts[tab]}</i>` : ''}
        </button>`).join('');

    ADMIN_TABS.forEach(tab => { $('tab-' + tab).hidden = tab !== state.adminTab; });

    $('adminTabs').onclick = event => {
        const button = event.target.closest('[data-tab]');
        if (!button) return;

        state.adminTab = button.dataset.tab;
        saveState();
        initAdminTabs();
        applyTranslations();
    };
}

function renderRequests() {
    const list = [...state.requests].reverse();

    $('requestList').innerHTML = list.length ? list.map(request => `
        <div class="list-row">
            <span>
                <b>${esc(request.label)}</b> · ${esc(TEACHERS[request.teacher] || request.teacher)}<br>
                <small>${esc(request.text)}</small><br>
                <small>${esc(request.reason)}</small>
            </span>
            ${request.status === 'pending'
                ? `<button class="btn primary" data-act="approve" data-id="${request.id}" data-i18n="approve"></button>
                   <button class="btn" data-act="reject" data-id="${request.id}" data-i18n="reject"></button>`
                : `<span class="status ${request.status}" data-i18n="st_${request.status}"></span>`}
        </div>`).join('') : `<p class="muted">${t('req_none')}</p>`;

    $('requestList').onclick = event => {
        const { act, id } = event.target.dataset;
        if (!act) return;

        const request = state.requests.find(item => item.id === Number(id));

        if (act === 'approve') {
            if (request.gk !== gridKey()) return showToast(t('err_context'), true);

            const result = applyRequest(request);
            if (result.error) return showToast(t(result.error) + (result.who ? ` (${result.who})` : ''), true);

            request.status = 'approved';
            showToast(t('req_approved'));
        } else {
            request.status = 'rejected';
            showToast(t('req_rejected'));
        }
        saveState();
        refresh();                                      // redraw timetable, badges and list
    };
}

function initPeoplePanel() {
    const tierOptions = Object.entries(TIER_CONFIG).map(([key, tier]) => [key, tier.name]);
    const roleOptions = [['teacher', t('teacher')], ['student', t('student')], ['admin', t('admin')]];
    const teacherOptions = Object.entries(TEACHERS);
    const saveSetting = () => { saveState(); showToast(t('saved')); };

    /* -- System settings -- */
    $('settings').innerHTML = `
        <div class="row">
            <label><span data-i18n="set_tier"></span><select id="tierSelect">${buildOptions(tierOptions)}</select></label>
            <label class="check"><input type="checkbox" id="selfReg" ${state.selfRegister ? 'checked' : ''}>
                <span data-i18n="set_self"></span></label>
            <label class="check"><input type="checkbox" id="domainOn" ${state.domains.on ? 'checked' : ''}>
                <span data-i18n="set_domain"></span></label>
        </div>
        <div class="row">
            <label><span data-i18n="set_dom_student"></span><input id="domStudent" value="${esc(state.domains.student)}"></label>
            <label><span data-i18n="set_dom_teacher"></span><input id="domTeacher" value="${esc(state.domains.teacher)}"></label>
        </div>`;

    bindSelect('tierSelect', state.tier, value => {
        state.tier = value;
        saveState();
        refresh();
    });
    $('selfReg').onchange = event => { state.selfRegister = event.target.checked; saveSetting(); };
    $('domainOn').onchange = event => { state.domains.on = event.target.checked; saveSetting(); };
    $('domStudent').onchange = event => { state.domains.student = normId(event.target.value).replace(/^@/, ''); saveSetting(); };
    $('domTeacher').onchange = event => { state.domains.teacher = normId(event.target.value).replace(/^@/, ''); saveSetting(); };

    /* -- Add a person to the list -- */
    $('addUser').innerHTML = `
        <div class="row">
            <label><span data-i18n="id_label"></span><input id="newId"></label>
            <label><span data-i18n="fullname"></span><input id="newName"></label>
            <label><span data-i18n="role"></span><select id="newRole">${buildOptions(roleOptions)}</select></label>
            <label id="newKeyWrap"><span data-i18n="teacher_acc"></span>
                <select id="newKey">${buildOptions(teacherOptions)}</select></label>
            <button class="btn primary" id="addBtn" data-i18n="add"></button>
        </div>`;

    const syncKeyField = () => { $('newKeyWrap').hidden = $('newRole').value !== 'teacher'; };

    $('newRole').onchange = syncKeyField;
    syncKeyField();

    $('addBtn').onclick = () => {
        const id = normId($('newId').value);
        const name = $('newName').value.trim();
        const role = $('newRole').value;

        if (!id || !name) return showToast(t('err_fields'), true);
        if (state.users.some(user => user.id === id)) return showToast(t('err_dup'), true);

        state.users.push({ id, name, role, status: 'active', ...(role === 'teacher' && { teacherKey: $('newKey').value }) });
        saveState();
        $('newId').value = '';
        $('newName').value = '';
        renderUsers();
    };

    /* -- People list -- */
    function renderUsers() {
        const me = currentUser();

        $('userList').innerHTML = state.users.map((user, index) => {
            const status = user.status === 'pending' ? 'pending' : user.password ? 'active' : 'invited';
            const isMe = user.id === me.id;

            return `
                <div class="list-row">
                    <span><b>${esc(user.name)}</b><br><small>${esc(user.id)}</small></span>
                    <select data-index="${index}" data-field="role" ${isMe ? 'disabled' : ''}>${buildOptions(roleOptions)}</select>
                    ${user.role === 'teacher'
                        ? `<select data-index="${index}" data-field="teacherKey">${buildOptions([['', '—'], ...teacherOptions])}</select>` : ''}
                    <span class="status ${status}" data-i18n="st_${status}"></span>
                    ${user.status === 'pending'
                        ? `<button class="btn primary" data-act="approve" data-index="${index}" data-i18n="approve"></button>` : ''}
                    ${isMe ? '' : `<button class="btn" data-act="remove" data-index="${index}" data-i18n="remove"></button>`}
                </div>`;
        }).join('');

        $('userList').querySelectorAll('select').forEach(select => {
            select.value = state.users[select.dataset.index][select.dataset.field] || '';
        });
        initAdminTabs();
        applyTranslations();
    }

    $('userList').onchange = event => {
        const { index, field } = event.target.dataset;
        if (field === undefined) return;

        state.users[index][field] = event.target.value;
        saveState();
        renderUsers();
    };

    $('userList').onclick = event => {
        const { act, index } = event.target.dataset;
        if (!act) return;

        const user = state.users[index];

        if (act === 'approve') {
            if (user.role === 'teacher' && !user.teacherKey) return showToast(t('err_nokey'), true);
            user.status = 'active';
        } else {
            state.users.splice(index, 1);
        }
        saveState();
        renderUsers();
    };

    renderUsers();
}


/* ==========================================================================
   10. BOOT
   ========================================================================== */

const PAGES = {
    index: initIndexPage,
    admin: initAdminScreen,
    teacher: initTeacherPage,
    student: initStudentPage,
};

/** Check the signed-in role, then build the page. */
function boot() {
    seedUsers();

    const page = document.body.dataset.page;
    if (!guard(page)) return;

    if (page !== 'index') renderNav();
    PAGES[page]();
    applyTranslations();
}

/** Re-render in place (used when language, tier or options change). */
function refresh() {
    boot();
}

boot();
