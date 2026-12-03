import type { AiLevelId, AppLanguage } from '../types';

export type DayPeriod = 'morning' | 'noon' | 'afternoon' | 'night';

export function getDayPeriod(date = new Date()): DayPeriod {
  const hour = date.getHours();
  if (hour >= 4 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 15) return 'noon';
  if (hour >= 15 && hour < 18) return 'afternoon';
  return 'night';
}

export const LANGUAGE_OPTIONS: Array<{
  id: AppLanguage;
  shortLabel: string;
  label: string;
}> = [
  { id: 'id', shortLabel: 'ID', label: 'Indonesia' },
  { id: 'en', shortLabel: 'EN', label: 'English' },
  { id: 'zh', shortLabel: '中文', label: '中文' },
];

export interface UiTranslations {
  sidebar: {
    newChat: string;
    searchPlaceholder: string;
    searchEmpty: string;
    historyEmpty: string;
    deleteConfirm: string;
    deleteBtn: string;
    cancelBtn: string;
    adminPanel: string;
    planPrefix: string;
    languageLabel: string;
    settingsLabel: string;
    projectsLabel: string;
    newProjectPlaceholder: string;
    allChatsLabel: string;
    ungroupedChatsLabel: string;
    moveToProjectLabel: string;
  };
  workspace: {
    temporaryChatTooltip: string;
    temporaryChatOffTooltip: string;
    temporaryNotice: string;
    activeModePrefix: string;
    promptInputPlaceholder: string;
    promptRefreshTooltip: string;
    promptSectionLabel: string;
    sourcesLabel: string;
    copy: string;
    copied: string;
    regenerate: string;
    closeError: string;
    editCancel: string;
    editSave: string;
    intelligenceLevelLabel: string;
    greetings: Record<DayPeriod, (name: string) => string>;
    subtitles: Record<DayPeriod, string>;
  };
  modeSelector: {
    chooseTitle: string;
    intelligenceLevel: string;
    activePlan: string;
    unlockUltra: string;
    unlockAt: (plan: string) => string;
    earthSubtitle: string;
    earthBullets: string[];
    galaxyTitleSuffix: string;
    galaxySubtitle: string;
    galaxyBullets: string[];
    levels: Record<AiLevelId, { name: string; summary: string }>;
  };
  settings: {
    title: string;
    tabs: {
      profile: string;
      billing: string;
      reflection: string;
      reminders: string;
      privacy: string;
      capabilities: string;
      appearance: string;
    };
    activePlanLabel: string;
    expiresLabel: string;
    upgradeBtn: string;
    cancelPlanBtn: string;
    quotaTitle: string;
    quotaReset: string;
    locked: string;
    unlimited: string;
    remainingOf: (remaining: number, limit: number) => string;
    themeTitle: string;
    themeSystem: string;
    themeLight: string;
    themeDark: string;
    legalTitle: string;
    privacyPolicy: string;
    termsOfService: string;
    logoutBtn: string;
  };
}

export const UI_COPY: Record<AppLanguage, UiTranslations> = {
  id: {
    sidebar: {
      newChat: 'Chat Baru',
      searchPlaceholder: 'Cari riwayat...',
      searchEmpty: 'Tidak ada percakapan yang cocok.',
      historyEmpty: 'Riwayat percakapan Anda akan muncul di sini.',
      deleteConfirm: 'Hapus chat?',
      deleteBtn: 'Hapus',
      cancelBtn: 'Batal',
      adminPanel: 'Panel Admin',
      planPrefix: 'Paket',
      languageLabel: 'Bahasa',
      settingsLabel: 'Pengaturan',
      projectsLabel: 'Proyek',
      newProjectPlaceholder: 'Nama proyek baru...',
      allChatsLabel: 'Semua Riwayat',
      ungroupedChatsLabel: 'Percakapan Umum',
      moveToProjectLabel: 'Pindah ke Proyek',
    },
    workspace: {
      temporaryChatTooltip: 'Aktifkan Pesan Sementara',
      temporaryChatOffTooltip: 'Nonaktifkan Pesan Sementara',
      temporaryNotice:
        'Mode Pesan Sementara aktif — percakapan ini tidak disimpan ke riwayat dan tidak dipakai untuk memori atau pelatihan model.',
      activeModePrefix: 'Mode aktif:',
      promptInputPlaceholder: 'Chat dengan YuFA',
      promptRefreshTooltip: 'Acak pertanyaan template',
      promptSectionLabel: 'Inspirasi pertanyaan',
      sourcesLabel: 'Tautan Sumber',
      copy: 'Salin',
      copied: 'Disalin',
      regenerate: 'Regenerate',
      closeError: 'Tutup',
      editCancel: 'Batal',
      editSave: 'Simpan & Kirim Ulang',
      intelligenceLevelLabel: 'Level Kecerdasan',
      greetings: {
        morning: (name) => `Selamat pagi, ${name}`,
        noon: (name) => `Selamat siang, ${name}`,
        afternoon: (name) => `Selamat sore, ${name}`,
        night: (name) => `Selamat malam, ${name}`,
      },
      subtitles: {
        morning: 'Awali hari dengan ide jernih. Apa yang ingin kita bahas pagi ini?',
        noon: 'Siap menemani aktivitas siang Anda. Ada topik yang ingin diselesaikan?',
        afternoon: 'Waktunya merapikan gagasan atau riset ringan sore ini.',
        night: 'Suasana tenang untuk berpikir lebih dalam. Apa yang sedang Anda kerjakan malam ini?',
      },
    },
    modeSelector: {
      chooseTitle: 'Pilih Model',
      intelligenceLevel: 'Level Kecerdasan',
      activePlan: 'Paket aktif:',
      unlockUltra: 'Buka dengan Ultra',
      unlockAt: (plan) => `Tersedia di ${plan}`,
      earthSubtitle: 'Model harian untuk penulisan, ringkasan, dan penyelesaian tugas rutin.',
      earthBullets: [
        'Menangani penyusunan naskah, penjelasan materi, dan konsultasi harian secara stabil',
        'Didukung sistem pengalihan otomatis agar tetap responsif saat beban tinggi',
        'Level Kecepatan dan Kepintaran tersedia bagi pengguna paket Max',
      ],
      galaxyTitleSuffix: 'Galaxy 1.2 (Eksklusif Ultra)',
      galaxySubtitle: 'Model khusus untuk penalaran logis, perhitungan eksakta, dan penelusuran rujukan.',
      galaxyBullets: [
        'Penelusuran referensi kredibel dilengkapi tautan aktif yang dapat diverifikasi',
        'Kalkulasi matematis, fisika, dan analisis teknis dengan notasi teratur',
        'Tersedia secara eksklusif bagi pengguna paket Ultra',
      ],
      levels: {
        1: {
          name: 'Standar',
          summary:
            'Diperuntukkan bagi tanya jawab harian, penyusunan draf ringkas, dan penjelasan konsep umum.',
        },
        2: {
          name: 'Kecepatan',
          summary:
            'Mengutamakan waktu tanggap singkat dan jawaban padat untuk kebutuhan kerja yang serba cepat.',
        },
        3: {
          name: 'Kepintaran',
          summary:
            'Menyusun uraian lebih rinci, membandingkan alternatif, serta meninjau persoalan secara menyeluruh.',
        },
        4: {
          name: 'Penalaran',
          summary:
            'Menangani pembuktian logika, kalkulasi matematis, dan analisis persoalan teknis secara bertahap.',
        },
        5: {
          name: 'Research Mendalam',
          summary:
            'Melakukan penelusuran referensi terverifikasi lintas sumber resmi beserta tautan rujukan yang aktif.',
        },
      },
    },
    settings: {
      title: 'Pengaturan',
      tabs: {
        profile: 'Profil',
        billing: 'Penagihan',
        reflection: 'Refleksi',
        reminders: 'Pengingat',
        privacy: 'Privasi & Keamanan',
        capabilities: 'Kecerdasan',
        appearance: 'Tema',
      },
      activePlanLabel: 'Status Langganan',
      expiresLabel: 'Berakhir pada:',
      upgradeBtn: 'Upgrade / Beli Plan',
      cancelPlanBtn: 'Batalkan Plan',
      quotaTitle: 'Sisa Chat Hari Ini per Level',
      quotaReset: 'Reset harian pukul 00:00 WIB',
      locked: 'Terkunci',
      unlimited: 'Unlimited',
      remainingOf: (remaining, limit) => `${remaining} / ${limit} tersisa`,
      themeTitle: 'Tema Tampilan',
      themeSystem: 'Mengikuti Sistem',
      themeLight: 'Putih / Terang',
      themeDark: 'Gelap (Nuansa Biru)',
      legalTitle: 'Kebijakan & Ketentuan',
      privacyPolicy: 'Kebijakan Privasi',
      termsOfService: 'Syarat & Kebijakan Layanan',
      logoutBtn: 'Keluar Akun',
    },
  },
  en: {
    sidebar: {
      newChat: 'New Chat',
      searchPlaceholder: 'Search history...',
      searchEmpty: 'No matching conversations found.',
      historyEmpty: 'Your conversation history will appear here.',
      deleteConfirm: 'Delete chat?',
      deleteBtn: 'Delete',
      cancelBtn: 'Cancel',
      adminPanel: 'Admin Panel',
      planPrefix: 'Plan',
      languageLabel: 'Language',
      settingsLabel: 'Settings',
      projectsLabel: 'Projects',
      newProjectPlaceholder: 'New project name...',
      allChatsLabel: 'All Chats',
      ungroupedChatsLabel: 'General Chats',
      moveToProjectLabel: 'Move to Project',
    },
    workspace: {
      temporaryChatTooltip: 'Enable Temporary Chat',
      temporaryChatOffTooltip: 'Disable Temporary Chat',
      temporaryNotice:
        'Temporary Chat active — not saved to history and excluded from memory or model training.',
      activeModePrefix: 'Active model:',
      promptInputPlaceholder: 'Chat with YuFA',
      promptRefreshTooltip: 'Shuffle prompt templates',
      promptSectionLabel: 'Suggested prompts',
      sourcesLabel: 'Source Links',
      copy: 'Copy',
      copied: 'Copied',
      regenerate: 'Regenerate',
      closeError: 'Close',
      editCancel: 'Cancel',
      editSave: 'Save & Resend',
      intelligenceLevelLabel: 'Intelligence Level',
      greetings: {
        morning: (name) => `Good morning, ${name}`,
        noon: (name) => `Good afternoon, ${name}`,
        afternoon: (name) => `Good afternoon, ${name}`,
        night: (name) => `Good evening, ${name}`,
      },
      subtitles: {
        morning: 'Start the day with crisp clarity. What would you like to explore this morning?',
        noon: 'Ready to power through your midday tasks. What are we working on?',
        afternoon: 'A great moment to refine ideas or dive into focused research.',
        night: 'Quiet hours for deep thinking. What is on your mind tonight?',
      },
    },
    modeSelector: {
      chooseTitle: 'Select Model',
      intelligenceLevel: 'Intelligence Level',
      activePlan: 'Active plan:',
      unlockUltra: 'Unlock with Ultra',
      unlockAt: (plan) => `Requires ${plan}`,
      earthSubtitle: 'Everyday model for drafting, summarizing, and routine inquiries.',
      earthBullets: [
        'Handles structured writing, topic explanations, and daily consultation reliably',
        'Automatic failover routing keeps replies steady under heavy demand',
        'Kecepatan and Kepintaran levels open with the Max plan',
      ],
      galaxyTitleSuffix: 'Galaxy 1.2 (Ultra Exclusive)',
      galaxySubtitle: 'Dedicated model for logical proofs, exact calculation, and verified research.',
      galaxyBullets: [
        'Cross-source reference lookup accompanied by active verifiable links',
        'Stepwise math, physics, and technical analysis in structured notation',
        'Exclusively included with the Ultra subscription plan',
      ],
      levels: {
        1: {
          name: 'Standar',
          summary: 'Suited for daily questions, concise drafting, and general conceptual clarity.',
        },
        2: {
          name: 'Kecepatan',
          summary: 'Prioritizes rapid response times and compact answers for fast workflows.',
        },
        3: {
          name: 'Kepintaran',
          summary: 'Provides thorough breakdowns, option comparisons, and structured evaluations.',
        },
        4: {
          name: 'Penalaran',
          summary: 'Handles formal logic, mathematical computation, and technical problem solving.',
        },
        5: {
          name: 'Research Mendalam',
          summary: 'Conducts multi-source verification across official references with active links.',
        },
      },
    },
    settings: {
      title: 'Settings',
      tabs: {
        profile: 'Profile',
        billing: 'Billing & Plan',
        reflection: 'Reflection',
        reminders: 'Reminders',
        privacy: 'Privacy & Security',
        capabilities: 'Capabilities',
        appearance: 'Theme',
      },
      activePlanLabel: 'Subscription Status',
      expiresLabel: 'Expires on:',
      upgradeBtn: 'Upgrade / Buy Plan',
      cancelPlanBtn: 'Cancel Plan',
      quotaTitle: 'Remaining Daily Chats by Level',
      quotaReset: 'Resets daily at 00:00 WIB',
      locked: 'Locked',
      unlimited: 'Unlimited',
      remainingOf: (remaining, limit) => `${remaining} / ${limit} left`,
      themeTitle: 'Appearance Theme',
      themeSystem: 'Follow System',
      themeLight: 'Light / White',
      themeDark: 'Dark (Blue Tint)',
      legalTitle: 'Policies & Terms',
      privacyPolicy: 'Privacy Policy',
      termsOfService: 'Terms & Conditions',
      logoutBtn: 'Sign Out',
    },
  },
  zh: {
    sidebar: {
      newChat: '新对话',
      searchPlaceholder: '搜索记录...',
      searchEmpty: '未找到匹配的对话。',
      historyEmpty: '您的对话记录将显示在这里。',
      deleteConfirm: '删除对话？',
      deleteBtn: '删除',
      cancelBtn: '取消',
      adminPanel: '管理面板',
      planPrefix: '方案',
      languageLabel: '语言',
      settingsLabel: '设置',
      projectsLabel: '项目文件夹',
      newProjectPlaceholder: '新项目名称...',
      allChatsLabel: '全部记录',
      ungroupedChatsLabel: '常规对话',
      moveToProjectLabel: '移动到项目',
    },
    workspace: {
      temporaryChatTooltip: '开启临时对话',
      temporaryChatOffTooltip: '关闭临时对话',
      temporaryNotice: '临时对话已开启 — 不会保存历史记录，也不会用于记忆或模型训练。',
      activeModePrefix: '当前模型：',
      promptInputPlaceholder: '与 YuFA 对话',
      promptRefreshTooltip: '换一批模板问题',
      promptSectionLabel: '推荐提问模板',
      sourcesLabel: '参考来源',
      copy: '复制',
      copied: '已复制',
      regenerate: '重新生成',
      closeError: '关闭',
      editCancel: '取消',
      editSave: '保存并重发',
      intelligenceLevelLabel: '智能等级',
      greetings: {
        morning: (name) => `早上好，${name}`,
        noon: (name) => `中午好，${name}`,
        afternoon: (name) => `下午好，${name}`,
        night: (name) => `晚上好，${name}`,
      },
      subtitles: {
        morning: '清晨思维最清晰，今天想先一起探讨什么？',
        noon: '午间时光，随时准备为您高效解答和整理思路。',
        afternoon: '下午适合深入研究或打磨灵感，有什么我可以帮您？',
        night: '夜深适合深度思考，今晚您想聊点什么？',
      },
    },
    modeSelector: {
      chooseTitle: '选择模型',
      intelligenceLevel: '智能等级',
      activePlan: '当前方案：',
      unlockUltra: '升级 Ultra 解锁',
      unlockAt: (plan) => `需 ${plan} 方案`,
      earthSubtitle: '适用于日常撰写、内容归纳与常规事务的稳定模型。',
      earthBullets: [
        '稳定处理日常问答、文稿起草与知识梳理任务',
        '支持自动切换保障，高负载时段依然保持流畅',
        'Max 方案解锁 Kecepatan 与 Kepintaran 等级',
      ],
      galaxyTitleSuffix: 'Galaxy 1.2（Ultra 专属）',
      galaxySubtitle: '专为逻辑推演、精确计算与权威文献检索打造的进阶模型。',
      galaxyBullets: [
        '检索权威可信来源并附带可直接访问的参考链接',
        '以严谨符号分步处理数学、物理与技术演算问题',
        'Ultra 订阅方案专属开放',
      ],
      levels: {
        1: { name: 'Standar', summary: '适合日常问答、精简草稿与常规概念梳理。' },
        2: { name: 'Kecepatan', summary: '优先保证快速响应与简洁明了的结果输出。' },
        3: { name: 'Kepintaran', summary: '提供更细致的逻辑拆解、方案比较与综合评估。' },
        4: { name: 'Penalaran', summary: '分步完成形式推理、数学演算与复杂技术分析。' },
        5: { name: 'Research Mendalam', summary: '跨权威来源核实资料并附上有效参考链接。' },
      },
    },
    settings: {
      title: '设置',
      tabs: {
        profile: '个人资料',
        billing: '账单与订阅',
        reflection: '30天回顾',
        reminders: '休息提醒',
        privacy: '隐私与安全',
        capabilities: '智能与能力',
        appearance: '主题外观',
      },
      activePlanLabel: '订阅状态',
      expiresLabel: '到期时间：',
      upgradeBtn: '升级 / 购买方案',
      cancelPlanBtn: '取消方案',
      quotaTitle: '今日各等级剩余对话次数',
      quotaReset: '每日 00:00 WIB 重置',
      locked: '未解锁',
      unlimited: '无限制',
      remainingOf: (remaining, limit) => `剩余 ${remaining} / ${limit}`,
      themeTitle: '界面主题',
      themeSystem: '跟随系统',
      themeLight: '浅色 / 亮白',
      themeDark: '深色（蓝色调）',
      legalTitle: '政策与条款',
      privacyPolicy: '隐私政策',
      termsOfService: '服务条款',
      logoutBtn: '退出登录',
    },
  },
};

export const PROMPT_TEMPLATES_BY_LANG: Record<AppLanguage, readonly string[]> = {
  id: [
    'Rangkum konsep fisika kuantum dengan analogi sederhana yang mudah diingat',
    'Bantu buat kerangka esai terstruktur tentang masa depan ekonomi hijau',
    'Jelaskan langkah demi langkah cara menyelesaikan integral parsial beserta contohnya',
    'Susun jadwal belajar 7 hari yang efektif untuk persiapan ujian akhir',
    'Apa kelebihan dan kekurangan bekerja remote dibanding bekerja penuh di kantor?',
    'Buatkan ide proyek teknologi kecil yang bermanfaat untuk mahasiswa atau pelajar',
    'Ceritakan asal-usul nama YuFA, sejarah singkat, dan filosofinya',
    'Bantu koreksi struktur argumen dan berikan sudut pandang pro-kontra yang objektif',
    'Jelaskan cara kerja bunga majemuk dalam investasi jangka panjang dengan contoh angka',
    'Rancang rutinitas pagi 45 menit agar lebih fokus dan produktif sepanjang hari',
    'Bandingkan pendekatan belajar aktif vs membaca ulang catatan secara ilmiah',
    'Buatkan template email profesional untuk menindaklanjuti lamaran kerja atau beasiswa',
    'Bagaimana cara memecah target besar 1 tahun menjadi langkah mingguan yang realistis?',
    'Jelaskan fenomena lubang hitam dan relativitas waktu dengan bahasa populer',
    'Berikan 5 latihan berpikir kritis sebelum mengambil keputusan besar',
    'Ringkas prinsip dasar desain antarmuka modern agar nyaman dibaca dan ringan',
  ],
  en: [
    'Explain quantum superposition using an intuitive everyday analogy',
    'Draft a structured essay outline on the future of clean energy economics',
    'Walk through integration by parts step-by-step with a clear worked example',
    'Build a focused 7-day study schedule ahead of final exams',
    'Compare the pros and cons of remote work versus full-time office culture objectively',
    'Suggest practical weekend software project ideas that sharpen real engineering skills',
    'Tell me the story behind the name YuFA, its timeline, and its core philosophy',
    'Analyze the trade-offs of starting a business while still studying',
    'Show how compound interest grows over 15 years using a concrete numerical breakdown',
    'Design a calm 45-minute morning routine that boosts deep focus all day',
    'Compare active recall versus passive rereading backed by learning science',
    'Write a crisp, polite follow-up email after a scholarship or job interview',
    'How can I break down an ambitious 1-year goal into measurable weekly milestones?',
    'Explain time dilation near a black hole in clear, engaging terms',
    'Share 5 critical-thinking checks to run before making a high-stakes decision',
    'Summarize key principles for crafting lightweight, distraction-free web interfaces',
  ],
  zh: [
    '用通俗易懂的日常类比解释量子力学中的叠加态概念',
    '帮我拟定一篇关于绿色经济未来发展的结构化论文大纲',
    '结合具体例题，分步骤讲解分部积分法的解题技巧',
    '为期末考试制定一份高效的 7 天冲刺复习计划',
    '客观分析远程办公与全职线下办公各自的优缺点',
    '推荐几个适合学生练习、既实用又能提升能力的轻量级编程项目',
    '介绍一下 YuFA 名字的由来、发展历程以及核心理念',
    '用具体数字举例说明长期投资中复利效应是如何滚雪球增长的',
    '设计一套 45 分钟的晨间高效习惯，帮助全天保持专注',
    '从认知科学角度对比主动回忆与反复阅读两种学习方式的效率',
    '帮我撰写一封得体、专业的面试或奖学金申请跟进邮件模板',
    '如何把一个宏大的年度目标拆解成每周可执行的具体行动？',
    '用浅显有趣的语言解释黑洞附近的时间膨胀效应',
    '在做重大人生或职业决定前，有哪些值得检查的批判性思维清单？',
    '针对一个复杂决策，帮我列出正反两方论点并给出理性权衡建议',
    '总结现代网页界面设计中保持轻量流畅与良好阅读体验的关键原则',
  ],
};

export function pickRotatingStarterPrompts(
  lang: AppLanguage,
  previous: readonly string[] = [],
  count = 4
): string[] {
  const pool = [...PROMPT_TEMPLATES_BY_LANG[lang]];
  const prevSet = new Set(previous);
  const freshPool = pool.filter((item) => !prevSet.has(item));
  const candidates = freshPool.length >= count ? freshPool : pool;

  // Fisher-Yates shuffle
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, count);
}
