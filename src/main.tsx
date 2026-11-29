import React, { useEffect, useMemo, useState, useRef } from 'react';
import {
  createRoot } from 'react-dom/client';
import {
  Gamepad2, Gift, LockKeyhole, Sparkles, UserRound, Search, ChevronDown, Gem, TrendingUp, Activity, Wallet, ShoppingBag, ArrowUpRight, X, ExternalLink, ShieldCheck, Moon, Sun, ArrowLeft, Plus, Trash2, ImagePlus, CheckCircle2, Upload, UserRoundCheck, Globe2, MessageSquare, Star, CreditCard, Phone, Banknote, RefreshCw, SlidersHorizontal, Share2, Rocket, Trophy, ArrowRight, ChevronRight, Check, Zap, Layers
} from 'lucide-react';
import './style.css';
import './design.css';

type Tab = 'games' | 'market' | 'reviews' | 'gifts' | 'event' | 'profile' | 'admin';
type Lang = 'EN' | 'RU' | 'ZH' | 'AR';
const LANG_LIST: [Lang, string][] = [['RU', 'Русский'], ['EN', 'English'], ['ZH', '中文'], ['AR', 'العربية']];
type Currency = 'RUB' | 'USD' | 'GRAM';
type WdCur = 'RUB' | 'GRAM' | 'USDT';
type ProfileData = { currency?: string; language?: string; rubCard?: string; rubCardBank?: string; rubPhone?: string; rubBank?: string; tonWallet?: string };
type UpgradeBrief = { collection: string; number: number; model: string; backdrop: string; symbol: string; image: string; source: string };
type FairInfo = { hash: string | null; clientSeed: string | null; nonce: number | null };
type ContractResult = { total: number; budget: number; targetPrice: number; pool: { count: number; min: number; max: number }; index: number; target: UpgradeBrief; stakes: UpgradeBrief[]; fair: FairInfo };
type CrashFinished = { status: 'cashed' | 'crashed'; multiplier: number; payout: number; bet: number; crashPoint: number; fair: FairInfo };
type CrashState = { active?: { id: string; bet: number; startedAt: number; serverNow: number } | null; finished?: CrashFinished; balance: number };
type FairState = { hash: string; clientSeed: string; nonce: number; since: number; revealed: { hash: string; serverSeed: string; clientSeed: string; games: number; at: number }[] };
type GameLogItem = { id: string; game: 'upgrade' | 'crash' | 'contract'; win: boolean; stake: number; payout: number; detail: Record<string, unknown>; at: number; fair: { hash: string; clientSeed: string | null; nonce: number | null; serverSeed: string | null } | null };
type UpgradeResult = { win: boolean; fair?: FairInfo; roll: number; chance: number; value: number; targetPrice: number; floorSource?: string; stake: UpgradeBrief; target: UpgradeBrief };
type FloorInfo = { collection: string; rub: number; gram: number | null; source: 'market' | 'fragment' | 'tonnel'; updatedAt: number };
type BuyStats = { balance: number; spent: number; purchases: number; frozen: number };
type Withdrawal = { id: string; telegramId?: string; method: 'card' | 'sbp' | 'ton'; currency: WdCur; amount: number; amountRub: number; status: 'pending' | 'paid' | 'rejected'; createdAt: number; details?: string; bank?: string | null };
const BANKS = ['Сбербанк', 'Т-Банк', 'Альфа-Банк', 'ВТБ', 'Райффайзенбанк', 'Газпромбанк', 'Открытие', 'Совкомбанк', 'Россельхозбанк', 'МКБ'];
function BankSelect({ value, onChange, tx }: { value: string; onChange: (v: string) => void; tx: (ru: string, en: string) => string }) {
  const [custom, setCustom] = useState(() => !!value && !BANKS.includes(value));
  useEffect(() => { if (value && !BANKS.includes(value)) setCustom(true); }, [value]);
  return <>
    <select value={custom ? '__custom' : value} onChange={e => { if (e.target.value === '__custom') { setCustom(true); if (BANKS.includes(value)) onChange(''); } else { setCustom(false); onChange(e.target.value); } }}>
      <option value="">—</option>{BANKS.map(b => <option key={b} value={b}>{b}</option>)}<option value="__custom">{tx('Другой банк…', 'Other bank…')}</option>
    </select>
    {custom && <input maxLength={40} value={value} onChange={e => onChange(e.target.value)} placeholder={tx('Название банка', 'Bank name')}/>}
  </>;
}

type Sort = 'featured' | 'low' | 'high' | 'cheap' | 'expensive';
type HistoryItem = { id: string; kind: 'purchase' | 'operation'; title: string; link: string | null; opType: 'topup' | 'profit' | null; amount: number; createdAt: number };
type Theme = 'light' | 'dark';
type TelegramUser = {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  photo_url?: string;
  is_premium?: boolean;
};
type ReviewItem = {
  id: string;
  username: string;
  rating: number;
  text: string;
  createdAt: number;
};
type GiftItem = {
  id: string;
  collection: string;
  number: number;
  model: string;
  modelRarity: string;
  backdrop: string;
  backdropRarity: string;
  symbol: string;
  symbolRarity: string;
  image: string;
  source: string;
  serial: string;
  price?: number | null;
  sellerId?: string | null;
};
type MyGift = Omit<GiftItem, 'id' | 'createdAt'> & { id: string; price: number | null };

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: { user?: TelegramUser };
        ready?: () => void;
        expand?: () => void;
        openTelegramLink?: (url: string) => void;
        onEvent?: (event: string, handler: () => void) => void;
        offEvent?: (event: string, handler: () => void) => void;
        HapticFeedback?: { impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void; notificationOccurred?: (type: 'error' | 'success' | 'warning') => void; selectionChanged?: () => void };
        platform?: string;
        version?: string;
        colorScheme?: 'light' | 'dark';
        setHeaderColor?: (color: string) => void;
        setBackgroundColor?: (color: string) => void;
      };
    };
  }
}

const STORAGE_KEY = 'playerok.catalog.v3';
const THEME_KEY = 'playerok.theme.v2';
const REVIEWS_STORAGE_KEY = 'playerok.reviews.v1';
const botUrl = 'https://t.me/Playerok_Guarantor_Bot';
const managerUrl = 'https://t.me/Mananger_Playerok';

// Коллекционные подарки Telegram. Все изображения ведут на публичные NFT-превью Fragment.
const nav: { id: Exclude<Tab, 'admin'>; label: string; ru: string; icon: typeof Gamepad2 }[] = [
  { id: 'games', label: 'Games', ru: 'Игры', icon: Gamepad2 },
  { id: 'market', label: 'Market', ru: 'Маркет', icon: Gift },
  { id: 'reviews', label: 'Reviews', ru: 'Отзывы', icon: MessageSquare },
  { id: 'gifts', label: 'My gifts', ru: 'Мои подарки', icon: LockKeyhole },
  { id: 'event', label: 'Event', ru: 'События', icon: Sparkles },
  { id: 'profile', label: 'Profile', ru: 'Профиль', icon: UserRound }
];

const copy = {
  EN: {
    games: 'Games are unavailable', gamesSub: 'Available games will appear here.', market: 'Telegram gifts',
    marketSub: 'Collectible Telegram gifts', my: 'My gifts', mySub: 'Your gifts, offers and purchase history in one place.',
    event: 'Events are unavailable', eventSub: 'New events and special offers will appear here.', profile: 'Profile',
    balance: 'BALANCE', spent: 'SPENT', purchases: 'PURCHASES', language: 'LANGUAGE', add: 'Add funds',
    fundSub: 'Deposits and withdrawals are currently unavailable.', search: 'Search gifts', featured: 'Featured',
    low: 'Lowest number', high: 'Highest number', listed: 'GIFTS IN CATALOG', floor: 'LOWEST NUMBER', volume: 'COLLECTIONS',
    openNumbers: 'Gift numbers', openDeals: 'Gift collections', unavailable: 'Unavailable', retry: 'Retry',
    offers: 'Offers', history: 'History', marketButton: 'Go to market',
    noPersonalGifts: 'You do not have any gifts yet.', noOffers: 'You do not have any offers yet.', noHistory: 'Your purchase history is empty.',
    reviews: 'Reviews', reviewsSub: 'Feedback from Playerok users', noReviews: 'No reviews yet', noReviewsSub: 'Reviews will appear here.', reviewCount: 'REVIEWS', averageRating: 'AVERAGE RATING',
    addReview: 'Add a review', reviewDate: 'Review date and time', statsTitle: 'User balance', userId: 'Telegram ID', modeAdd: 'Add', modeSet: 'Set', statsSave: 'Apply', statsDone: 'Saved', statsInvalid: 'Check the ID and values.', reviewUsername: 'Username / nickname', reviewRating: 'Rating', reviewText: 'Review text', saveReview: 'Publish review',
    reviewAdded: 'Review added', reviewRemoved: 'Review removed', invalidReview: 'Enter a nickname and review text, then choose 1–5 stars.',
    adminReviews: 'Manage reviews', reviewList: 'Published reviews',
    model: 'MODEL', backdrop: 'BACKGROUND', symbol: 'PATTERN', collection: 'COLLECTION',
    bot: 'Open Telegram bot', gamesInfo: 'This section is currently empty.',
    telegramConnect: 'Open this app from Telegram to show your profile.', connect: 'Open Telegram bot',
    account: 'TELEGRAM ACCOUNT', connected: 'Telegram profile connected', notConnected: 'Telegram profile not found',
    premium: 'TELEGRAM PREMIUM', admin: 'Manage catalog', adminTitle: 'Admin panel', adminSub: 'Add and remove collectible gifts from the catalog.', adminDenied: 'Administrator access is required.',
    localOnly: 'Shared database connected. Gifts and reviews are visible to every visitor; only authorized administrators can change them.',
    databaseUnavailable: 'Shared database is not connected yet. Add the Supabase environment variables in Vercel and run the SQL setup.',
    importLocal: 'Transfer saved data from this device', importDone: 'Local data transferred to the shared database.',
    addGift: 'Add a gift', collectionName: 'Gift collection', number: 'Gift number', modelName: 'Model', modelRarity: 'Model rarity',
    background: 'Background', backgroundRarity: 'Background rarity', pattern: 'Pattern', patternRarity: 'Pattern rarity',
    imageUrl: 'Custom image URL (optional)', nftUrl: 'Paste Telegram NFT link', imageHint: 'Just paste a Telegram NFT link, for example https://t.me/nft/JellyBunny-12779. Collection, number and gift image will fill in automatically — no image URL needed.', imagePreview: 'Image preview',
    saveGift: 'Add to market', catalogList: 'Catalog items', delete: 'Delete',
    added: 'Gift added to catalog', removed: 'Gift removed', invalid: 'Fill in the NFT link (or collection and number), model, background and pattern.',
    openNft: 'View on Telegram', photo: 'Telegram avatar', notInTelegram: 'Not opened from Telegram',
    dark: 'Dark theme', light: 'Light theme', back: 'Back', id: 'TELEGRAM ID', username: 'USERNAME',
    userName: 'NAME', total: 'ITEMS'
  },
  RU: {
    games: 'Игры недоступны', gamesSub: 'Здесь появятся доступные игры.', market: 'Подарки Telegram',
    marketSub: 'Коллекционные подарки Telegram', my: 'Мои подарки', mySub: 'Подарки, предложения и история покупок в одном месте.',
    event: 'События недоступны', eventSub: 'Здесь появятся события и специальные предложения.', profile: 'Профиль',
    balance: 'БАЛАНС', spent: 'ПОТРАЧЕНО', purchases: 'ПОКУПКИ', language: 'ЯЗЫК', add: 'Пополнить баланс',
    fundSub: 'Пополнение и вывод средств пока недоступны.', search: 'Поиск подарков', featured: 'Рекомендуемые',
    low: 'Сначала меньший номер', high: 'Сначала больший номер', listed: 'ПОДАРКОВ В КАТАЛОГЕ', floor: 'МИНИМАЛЬНЫЙ НОМЕР', volume: 'КОЛЛЕКЦИИ',
    openNumbers: 'Номера подарков', openDeals: 'Коллекции подарков', unavailable: 'Недоступно', retry: 'Повторить',
    offers: 'Предложения', history: 'История', marketButton: 'Перейти в маркет',
    noPersonalGifts: 'У вас пока нет подарков.', noOffers: 'Пока нет предложений.', noHistory: 'История покупок пока пуста.',
    reviews: 'Отзывы', reviewsSub: 'Отзывы пользователей Playerok', noReviews: 'Отзывов пока нет', noReviewsSub: 'Здесь будут опубликованы отзывы.', reviewCount: 'ОТЗЫВОВ', averageRating: 'СРЕДНЯЯ ОЦЕНКА',
    addReview: 'Добавить отзыв', reviewDate: 'Дата и время отзыва', statsTitle: 'Баланс пользователя', userId: 'Telegram ID', modeAdd: 'Добавить', modeSet: 'Установить', statsSave: 'Применить', statsDone: 'Сохранено', statsInvalid: 'Проверьте ID и значения.', reviewUsername: 'Имя пользователя / ник', reviewRating: 'Оценка', reviewText: 'Текст отзыва', saveReview: 'Опубликовать отзыв',
    reviewAdded: 'Отзыв добавлен', reviewRemoved: 'Отзыв удалён', invalidReview: 'Укажи ник, текст отзыва и оценку от 1 до 5 звёзд.',
    adminReviews: 'Управление отзывами', reviewList: 'Опубликованные отзывы',
    model: 'МОДЕЛЬ', backdrop: 'ФОН', symbol: 'УЗОР', collection: 'КОЛЛЕКЦИЯ',
    bot: 'Открыть Telegram-бота', gamesInfo: 'Раздел пока пуст.',
    telegramConnect: 'Открой приложение через Telegram, чтобы увидеть свой профиль.', connect: 'Открыть Telegram-бота',
    account: 'АККАУНТ TELEGRAM', connected: 'Профиль Telegram подключён', notConnected: 'Профиль Telegram не найден',
    premium: 'TELEGRAM PREMIUM', admin: 'Управление каталогом', adminTitle: 'Панель администратора', adminSub: 'Добавление и удаление коллекционных подарков.', adminDenied: 'Доступ разрешён только администраторам.',
    localOnly: 'Общая база подключена. Подарки и отзывы видны всем посетителям; изменять их могут только администраторы.',
    databaseUnavailable: 'Общая база ещё не подключена. Добавь переменные Supabase в Vercel и выполни SQL-настройку.',
    importLocal: 'Перенести данные с этого устройства', importDone: 'Локальные данные перенесены в общую базу.',
    addGift: 'Добавить подарок', collectionName: 'Коллекция подарка', number: 'Номер подарка', modelName: 'Модель', modelRarity: 'Редкость модели',
    background: 'Фон', backgroundRarity: 'Редкость фона', pattern: 'Узор', patternRarity: 'Редкость узора',
    imageUrl: 'Своя ссылка на изображение (необязательно)', nftUrl: 'Вставь ссылку на Telegram NFT', imageHint: 'Просто вставь ссылку на подарок, например https://t.me/nft/JellyBunny-12779. Коллекция, номер и изображение заполнятся автоматически — искать ссылку на картинку не нужно.', imagePreview: 'Предпросмотр изображения',
    saveGift: 'Добавить в маркет', catalogList: 'Подарки в каталоге', delete: 'Удалить',
    added: 'Подарок добавлен в каталог', removed: 'Подарок удалён', invalid: 'Заполни ссылку на NFT (или коллекцию и номер), модель, фон и узор.',
    openNft: 'Открыть в Telegram', photo: 'Аватар Telegram', notInTelegram: 'Приложение открыто не из Telegram',
    dark: 'Тёмная тема', light: 'Светлая тема', back: 'Назад', id: 'TELEGRAM ID', username: 'ИМЯ ПОЛЬЗОВАТЕЛЯ',
    userName: 'ИМЯ', total: 'ЛОТОВ'
  }
};

const copyAll: Record<Lang, typeof copy.EN> = { ...copy, ZH: { ...copy.EN, ...{"games": "游戏暂不可用", "gamesSub": "可用游戏将显示在这里。", "market": "Telegram 礼物", "marketSub": "Telegram 收藏礼物", "my": "我的礼物", "mySub": "您的礼物、报价和购买记录集中在这里。", "event": "活动暂不可用", "eventSub": "新活动和特别优惠将显示在这里。", "profile": "个人资料", "balance": "余额", "spent": "已花费", "purchases": "购买次数", "language": "语言", "add": "充值", "fundSub": "充值和提现暂不可用。", "search": "搜索礼物", "featured": "推荐", "low": "编号从小到大", "high": "编号从大到小", "listed": "目录中的礼物", "floor": "最小编号", "volume": "收藏系列", "openNumbers": "礼物编号", "openDeals": "礼物系列", "unavailable": "不可用", "retry": "重试", "offers": "报价", "history": "历史", "marketButton": "前往市场", "noPersonalGifts": "您还没有任何礼物。", "noOffers": "您还没有任何报价。", "noHistory": "您的购买记录为空。", "reviews": "评价", "reviewsSub": "Playerok 用户的反馈", "noReviews": "暂无评价", "noReviewsSub": "评价将显示在这里。", "reviewCount": "评价数", "averageRating": "平均评分", "model": "模型", "backdrop": "背景", "symbol": "图案", "collection": "系列", "bot": "打开 Telegram 机器人", "gamesInfo": "此部分目前为空。", "telegramConnect": "请从 Telegram 打开此应用以显示您的资料。", "connect": "打开 Telegram 机器人", "account": "TELEGRAM 账号", "connected": "Telegram 资料已连接", "notConnected": "未找到 Telegram 资料", "premium": "TELEGRAM 会员", "openNft": "在 Telegram 查看", "photo": "Telegram 头像", "notInTelegram": "未从 Telegram 打开", "dark": "深色主题", "light": "浅色主题", "back": "返回", "username": "用户名", "userName": "姓名", "total": "项目"} }, AR: { ...copy.EN, ...{"games": "الألعاب غير متاحة", "gamesSub": "ستظهر الألعاب المتاحة هنا.", "market": "هدايا تيليجرام", "marketSub": "هدايا تيليجرام القابلة للجمع", "my": "هداياي", "mySub": "هداياك وعروضك وسجل مشترياتك في مكان واحد.", "event": "الفعاليات غير متاحة", "eventSub": "ستظهر الفعاليات والعروض الخاصة هنا.", "profile": "الملف الشخصي", "balance": "الرصيد", "spent": "المصروف", "purchases": "المشتريات", "language": "اللغة", "add": "إضافة رصيد", "fundSub": "الإيداع والسحب غير متاحين حالياً.", "search": "ابحث عن الهدايا", "featured": "المميزة", "low": "الرقم الأصغر أولاً", "high": "الرقم الأكبر أولاً", "listed": "الهدايا في الكتالوج", "floor": "أصغر رقم", "volume": "المجموعات", "openNumbers": "أرقام الهدايا", "openDeals": "مجموعات الهدايا", "unavailable": "غير متاح", "retry": "إعادة المحاولة", "offers": "العروض", "history": "السجل", "marketButton": "الانتقال إلى السوق", "noPersonalGifts": "ليس لديك أي هدايا بعد.", "noOffers": "ليس لديك أي عروض بعد.", "noHistory": "سجل مشترياتك فارغ.", "reviews": "التقييمات", "reviewsSub": "آراء مستخدمي Playerok", "noReviews": "لا توجد تقييمات بعد", "noReviewsSub": "ستظهر التقييمات هنا.", "reviewCount": "التقييمات", "averageRating": "متوسط التقييم", "model": "النموذج", "backdrop": "الخلفية", "symbol": "النقش", "collection": "المجموعة", "bot": "فتح بوت تيليجرام", "gamesInfo": "هذا القسم فارغ حالياً.", "telegramConnect": "افتح هذا التطبيق من تيليجرام لعرض ملفك الشخصي.", "connect": "فتح بوت تيليجرام", "account": "حساب تيليجرام", "connected": "تم ربط ملف تيليجرام", "notConnected": "لم يتم العثور على ملف تيليجرام", "premium": "تيليجرام بريميوم", "openNft": "عرض في تيليجرام", "photo": "صورة تيليجرام", "notInTelegram": "لم يُفتح من تيليجرام", "dark": "المظهر الداكن", "light": "المظهر الفاتح", "back": "رجوع", "username": "اسم المستخدم", "userName": "الاسم", "total": "العناصر"} } };
// Переводы коротких строк интерфейса (ключ — английский текст) для китайского и арабского; без перевода показывается английский.
const LOC: Record<'ZH' | 'AR', Record<string, string>> = { ZH: {"Other bank…": "其他银行…", "Bank name": "银行名称", "This is your gift": "这是您的礼物", "Purchase is not available yet": "暂时无法购买", "Listed for sale": "已上架出售", "Removed from sale": "已下架", "Details saved": "收款信息已保存", "Save your payout details in the profile first": "请先在个人资料中保存收款信息", "Enter an amount": "请输入金额", "Sales profit": "销售收益", "Top-up via manager": "通过经理充值", "Filters": "筛选", "Reset": "重置", "Price, ₽": "价格，₽", "from": "从", "to": "到", "By price": "按价格", "Cheapest first": "价格从低到高", "Priciest first": "价格从高到低", "Rarity (rarest trait)": "稀有度（按最稀有特征）", "Any": "不限", "For sale only": "仅显示在售", "Share": "分享", "Deposit gifts": "存入礼物", "Send the gift to": "请将礼物发送给", "After a check it will appear here and you can list it for sale.": "审核后礼物会出现在这里，您可以将其上架出售。", "Send a gift": "发送礼物", "For sale": "在售", "List": "上架", "Change price": "修改价格", "List for sale": "上架出售", "Remove": "下架", "Frozen for withdrawal": "提现冻结中", "Currency": "货币", "Payout details": "收款信息", "Shared by the bot and the app. Withdrawals go only to the saved details.": "机器人与应用共用。提现仅发送到已保存的收款信息。", "Bank card · RUB": "银行卡 · RUB", "Card number": "卡号", "Card bank": "银行卡开户行", "SBP · RUB": "SBP · RUB", "Phone number": "手机号", "SBP bank": "SBP 银行", "TON wallet · GRAM / USDT": "TON 钱包 · GRAM / USDT", "Wallet address": "钱包地址", "Save details": "保存收款信息", "Haptics": "震动", "Sounds": "声音", "Purchase history": "购买记录", "No purchases yet.": "暂无购买。", "Transaction history": "交易记录", "Withdrawal": "提现", "Card": "银行卡", "SBP": "SBP", "Pending": "处理中", "Paid": "已支付", "Rejected": "已拒绝", "No transactions yet.": "暂无交易。", "WITHDRAWAL": "提现", "Withdraw funds": "提现", "Processed within 48 hours": "48 小时内处理", "Saved details": "已保存的收款信息", "No details saved": "尚未保存收款信息", "Add details": "添加收款信息", "Amount": "金额", "MAX": "全部", "YOU RECEIVE": "您将收到", "will be frozen": "将冻结", "Withdraw": "提现", "Insufficient balance. ": "余额不足。", "The request was sent to the administrator. The amount is frozen until it is processed (up to 48 hours). Questions: ": "申请已发送给管理员。金额将冻结至处理完成（最长 48 小时）。咨询：", "Withdrawals go only to your saved details: card and SBP in rubles, TON wallet in GRAM or USDT.": "提现仅发送到您保存的收款信息：银行卡和 SBP 使用卢布，TON 钱包使用 GRAM 或 USDT。", "Gift marketplace": "礼物市场", "Connecting": "正在连接", "Loading gifts": "正在加载礼物", "Almost ready": "即将完成", "Welcome to Playerok": "欢迎来到 Playerok", "Choose your language and currency. You can change them later in the profile.": "请选择语言和货币，稍后可在个人资料中更改。", "Language": "语言", "Continue": "继续", "Insufficient balance": "余额不足", "Price": "价格", "your balance": "您的余额", "Top up via the bot or the manager.": "请通过机器人或经理充值。", "Top up via bot": "通过机器人充值", "Contact manager": "联系经理", "en-US": "zh-CN", "Games": "游戏", "Market": "市场", "Reviews": "评价", "My gifts": "我的礼物", "Event": "活动", "Profile": "个人资料"}, AR: {"Other bank…": "بنك آخر…", "Bank name": "اسم البنك", "This is your gift": "هذه هديتك", "Purchase is not available yet": "الشراء غير متاح حالياً", "Listed for sale": "تم العرض للبيع", "Removed from sale": "تم إلغاء العرض", "Details saved": "تم حفظ البيانات", "Save your payout details in the profile first": "احفظ بيانات السحب في الملف الشخصي أولاً", "Enter an amount": "أدخل المبلغ", "Sales profit": "أرباح المبيعات", "Top-up via manager": "إيداع عبر المدير", "Filters": "التصفية", "Reset": "إعادة ضبط", "Price, ₽": "السعر، ₽", "from": "من", "to": "إلى", "By price": "حسب السعر", "Cheapest first": "الأرخص أولاً", "Priciest first": "الأغلى أولاً", "Rarity (rarest trait)": "الندرة (أندر سمة)", "Any": "أي", "For sale only": "المعروض للبيع فقط", "Share": "مشاركة", "Deposit gifts": "إيداع الهدايا", "Send the gift to": "أرسل الهدية إلى", "After a check it will appear here and you can list it for sale.": "بعد التحقق ستظهر هنا ويمكنك عرضها للبيع.", "Send a gift": "إرسال هدية", "For sale": "للبيع", "List": "عرض", "Change price": "تغيير السعر", "List for sale": "عرض للبيع", "Remove": "إزالة", "Frozen for withdrawal": "مجمّد للسحب", "Currency": "العملة", "Payout details": "بيانات السحب", "Shared by the bot and the app. Withdrawals go only to the saved details.": "مشتركة بين البوت والتطبيق. يتم السحب فقط إلى البيانات المحفوظة.", "Bank card · RUB": "بطاقة بنكية · RUB", "Card number": "رقم البطاقة", "Card bank": "بنك البطاقة", "SBP · RUB": "SBP · RUB", "Phone number": "رقم الهاتف", "SBP bank": "بنك SBP", "TON wallet · GRAM / USDT": "محفظة TON · GRAM / USDT", "Wallet address": "عنوان المحفظة", "Save details": "حفظ البيانات", "Haptics": "الاهتزاز", "Sounds": "الأصوات", "Purchase history": "سجل المشتريات", "No purchases yet.": "لا توجد مشتريات بعد.", "Transaction history": "سجل العمليات", "Withdrawal": "سحب", "Card": "بطاقة", "SBP": "SBP", "Pending": "قيد المعالجة", "Paid": "تم الدفع", "Rejected": "مرفوض", "No transactions yet.": "لا توجد عمليات بعد.", "WITHDRAWAL": "السحب", "Withdraw funds": "سحب الأموال", "Processed within 48 hours": "تتم المعالجة خلال 48 ساعة", "Saved details": "البيانات المحفوظة", "No details saved": "لا توجد بيانات محفوظة", "Add details": "إضافة بيانات", "Amount": "المبلغ", "MAX": "الكل", "YOU RECEIVE": "ستستلم", "will be frozen": "سيتم تجميده", "Withdraw": "سحب", "Insufficient balance. ": "الرصيد غير كافٍ. ", "The request was sent to the administrator. The amount is frozen until it is processed (up to 48 hours). Questions: ": "تم إرسال الطلب إلى المسؤول. المبلغ مجمّد حتى المعالجة (حتى 48 ساعة). للاستفسار: ", "Withdrawals go only to your saved details: card and SBP in rubles, TON wallet in GRAM or USDT.": "يتم السحب فقط إلى بياناتك المحفوظة: البطاقة وSBP بالروبل، ومحفظة TON بعملة GRAM أو USDT.", "Gift marketplace": "سوق الهدايا", "Connecting": "جارٍ الاتصال", "Loading gifts": "جارٍ تحميل الهدايا", "Almost ready": "على وشك الانتهاء", "Welcome to Playerok": "مرحباً بك في Playerok", "Choose your language and currency. You can change them later in the profile.": "اختر لغتك وعملتك. يمكنك تغييرهما لاحقاً في الملف الشخصي.", "Language": "اللغة", "Continue": "متابعة", "Insufficient balance": "الرصيد غير كافٍ", "Price": "السعر", "your balance": "رصيدك", "Top up via the bot or the manager.": "اشحن الرصيد عبر البوت أو المدير.", "Top up via bot": "الشحن عبر البوت", "Contact manager": "التواصل مع المدير", "en-US": "ar", "Games": "الألعاب", "Market": "السوق", "Reviews": "التقييمات", "My gifts": "هداياي", "Event": "الفعاليات", "Profile": "الملف الشخصي"} };
Object.assign(LOC.ZH, {"Games": "游戏", "Stake your NFT and upgrade it into a pricier one": "押上您的 NFT，升级为更贵的 NFT", "Your NFT": "您的 NFT", "You get": "您将获得", "chance": "概率", "Upgrade": "升级", "All": "全部", "My NFTs": "我的 NFT", "No suitable NFTs in the market": "市场中没有合适的 NFT", "You have no gifts to upgrade": "您没有可升级的礼物", "Floor": "地板价", "No floor price for this collection in the market": "市场中没有该系列的地板价", "Chance is below 1%, choose a cheaper NFT": "概率低于 1%，请选择更便宜的 NFT", "Your NFT is valued at its collection floor (the lowest market price). Chance = floor ÷ target price. A lost NFT stays with the market, a won one goes straight to My gifts.": "您的 NFT 按其系列地板价（市场最低价）估值。概率 = 地板价 ÷ 目标价格。输掉的 NFT 留在市场，赢得的会直接进入“我的礼物”。", "You won!": "您赢了！", "Better luck next time": "下次好运", "The gift is now in My gifts": "礼物已进入“我的礼物”", "Your NFT stayed with the market": "您的 NFT 留在了市场", "Chance": "概率", "roll": "点数", "Play again": "再玩一次", "This gift is no longer available": "此礼物已不可用", "This gift is listed for sale": "此礼物正在出售", "This NFT is no longer available": "此 NFT 已不可用", "No floor price for this collection": "该系列没有地板价", "The price changed, try again": "价格已变化，请重试", "Choose an NFT worth more than yours": "请选择比您的更贵的 NFT"});
Object.assign(LOC.AR, {"Games": "الألعاب", "Stake your NFT and upgrade it into a pricier one": "راهن بـ NFT الخاص بك وحوّله إلى NFT أغلى", "Your NFT": "NFT الخاص بك", "You get": "ستحصل على", "chance": "الاحتمال", "Upgrade": "ترقية", "All": "الكل", "My NFTs": "NFT الخاصة بي", "No suitable NFTs in the market": "لا توجد NFT مناسبة في السوق", "You have no gifts to upgrade": "ليس لديك هدايا للترقية", "Floor": "الحد الأدنى", "No floor price for this collection in the market": "لا يوجد حد أدنى للسعر لهذه المجموعة في السوق", "Chance is below 1%, choose a cheaper NFT": "الاحتمال أقل من 1%، اختر NFT أرخص", "Your NFT is valued at its collection floor (the lowest market price). Chance = floor ÷ target price. A lost NFT stays with the market, a won one goes straight to My gifts.": "تُقدَّر قيمة NFT الخاص بك بالحد الأدنى لسعر مجموعته (أقل سعر في السوق). الاحتمال = الحد الأدنى ÷ سعر الهدف. الـ NFT الخاسر يبقى في السوق، والرابح يذهب مباشرة إلى «هداياي».", "You won!": "لقد فزت!", "Better luck next time": "حظاً أوفر في المرة القادمة", "The gift is now in My gifts": "الهدية الآن في «هداياي»", "Your NFT stayed with the market": "بقي NFT الخاص بك في السوق", "Chance": "الاحتمال", "roll": "الرقم", "Play again": "العب مجدداً", "This gift is no longer available": "هذه الهدية لم تعد متاحة", "This gift is listed for sale": "هذه الهدية معروضة للبيع", "This NFT is no longer available": "هذا الـ NFT لم يعد متاحاً", "No floor price for this collection": "لا يوجد حد أدنى لسعر هذه المجموعة", "The price changed, try again": "تغيّر السعر، حاول مرة أخرى", "Choose an NFT worth more than yours": "اختر NFT أغلى من الخاص بك"});
Object.assign(LOC.ZH, {"Play": "开始", "Slide to buy": "滑动购买", "Purchasing": "正在购买", "Balance after purchase": "购买后余额", "The gift will appear in My gifts right away.": "礼物将立即出现在“我的礼物”中。", "Gift purchased and added to My gifts": "礼物已购买并添加到“我的礼物”", "GetGems floor": "GetGems 地板价", "Playerok market floor": "Playerok 市场地板价", "just now": "刚刚", "min ago": "分钟前", "No floor price available for this collection": "该系列暂无地板价", "Could not get the GetGems floor, try again later": "无法获取 GetGems 地板价，请稍后重试", "This gift is no longer available": "此礼物已不可用", "The price changed. The catalog was refreshed, try again": "价格已变化，目录已刷新，请重试", "The purchase could not be completed": "无法完成购买", "Your NFT is valued at the live market floor of its collection (the lowest listed price). Chance = floor ÷ target price. A lost NFT stays with the market, a won one goes straight to My gifts.": "您的 NFT 按其系列在 GetGems 的实时地板价（最低挂牌价）估值。概率 = 地板价 ÷ 目标价格。输掉的 NFT 留在市场，赢得的会直接进入“我的礼物”。"});
Object.assign(LOC.AR, {"Play": "العب", "Slide to buy": "اسحب للشراء", "Purchasing": "جارٍ الشراء", "Balance after purchase": "الرصيد بعد الشراء", "The gift will appear in My gifts right away.": "ستظهر الهدية في «هداياي» فوراً.", "Gift purchased and added to My gifts": "تم شراء الهدية وإضافتها إلى «هداياي»", "GetGems floor": "الحد الأدنى في GetGems", "Playerok market floor": "الحد الأدنى في سوق Playerok", "just now": "الآن", "min ago": "دقيقة مضت", "No floor price available for this collection": "لا يوجد حد أدنى لسعر هذه المجموعة", "Could not get the GetGems floor, try again later": "تعذّر الحصول على الحد الأدنى من GetGems، حاول لاحقاً", "This gift is no longer available": "لم تعد هذه الهدية متاحة", "The price changed. The catalog was refreshed, try again": "تغيّر السعر وتم تحديث الكتالوج، حاول مرة أخرى", "The purchase could not be completed": "تعذّر إتمام الشراء", "Your NFT is valued at the live market floor of its collection (the lowest listed price). Chance = floor ÷ target price. A lost NFT stays with the market, a won one goes straight to My gifts.": "تُقدَّر قيمة NFT الخاص بك بالحد الأدنى الفعلي لسعر مجموعته على GetGems (أقل سعر معروض). الاحتمال = الحد الأدنى ÷ سعر الهدف. الـ NFT الخاسر يبقى في السوق، والرابح يذهب مباشرة إلى «هداياي»."});
Object.assign(LOC.ZH, {"Contract": "合约", "Crash": "Crash", "Swap 3–10 of your NFTs for one random reward": "用 3–10 个 NFT 换取一个随机奖励", "The multiplier grows, cash out before it crashes": "倍数不断上升，在崩盘前提现", "Provably Fair": "可证明公平", "Selected": "已选择", "Total at floor": "地板价总额", "Budget (−5%)": "预算（−5%）", "Possible rewards": "可能的奖励", "Select at least 3 NFTs": "请至少选择 3 个 NFT", "No suitable rewards, add more NFTs": "没有合适的奖励，请添加更多 NFT", "Sign contract": "签署合约", "Contract completed": "合约已完成", "Given": "已付出", "received": "获得", "Reward pool": "奖励池", "Close": "关闭", "You have no gifts for a contract": "您没有可用于合约的礼物", "Balance": "余额", "Bet, ₽": "下注，₽", "Auto cash-out, x (optional)": "自动提现 x（可选）", "Place bet": "下注", "Cash out": "提现", "Place your bet": "请下注", "Growing…": "上升中…", "Crashed!": "崩盘！", "Cashed out!": "已提现！", "Cashed out at": "提现于", "Crashed at": "崩盘于", "Crash point": "崩盘点", "Minimum bet is 10 ₽": "最低下注 10 ₽", "A round is already running": "回合已在进行", "The round is already over": "回合已结束", "Select 3 to 10 NFTs": "请选择 3 到 10 个 NFT", "One of the gifts is unavailable": "其中一个礼物不可用", "A gift is listed for sale": "有礼物正在出售", "The reward is gone, try again": "奖励已不可用，请重试", "No floor price for a collection": "某系列没有地板价", "Floor price is temporarily unavailable": "地板价暂时不可用", "Server seed hash (SHA-256)": "服务器种子哈希 (SHA-256)", "Your client seed": "您的客户端种子", "Games on this seed": "此种子的游戏数", "Rotate seed and reveal the old one": "更换种子并公开旧种子", "Revealed seed": "已公开的种子", "games": "局", "Verify a game": "验证游戏", "Server seed (revealed)": "服务器种子（已公开）", "Client seed": "客户端种子", "Verify": "验证", "Game history": "游戏记录", "No games yet.": "暂无游戏。", "win": "胜", "loss": "负", "crash": "崩盘", "Client seed saved": "客户端种子已保存", "Seed rotated, the old one is revealed": "种子已更换，旧种子已公开", "The server seed of this game is revealed after you rotate the seed.": "更换种子后将公开此局的服务器种子。", "Check the server seed": "请检查服务器种子"});
Object.assign(LOC.AR, {"Contract": "العقد", "Crash": "Crash", "Swap 3–10 of your NFTs for one random reward": "بدّل 3–10 من NFT الخاصة بك بمكافأة عشوائية واحدة", "The multiplier grows, cash out before it crashes": "المضاعف يرتفع، اسحب قبل الانهيار", "Provably Fair": "نزاهة قابلة للإثبات", "Selected": "المحدد", "Total at floor": "الإجمالي بالحد الأدنى", "Budget (−5%)": "الميزانية (−5%)", "Possible rewards": "المكافآت المحتملة", "Select at least 3 NFTs": "اختر 3 NFT على الأقل", "No suitable rewards, add more NFTs": "لا توجد مكافآت مناسبة، أضف المزيد من NFT", "Sign contract": "توقيع العقد", "Contract completed": "اكتمل العقد", "Given": "المدفوع", "received": "المستلم", "Reward pool": "مجموعة المكافآت", "Close": "إغلاق", "You have no gifts for a contract": "ليس لديك هدايا للعقد", "Balance": "الرصيد", "Bet, ₽": "الرهان، ₽", "Auto cash-out, x (optional)": "سحب تلقائي x (اختياري)", "Place bet": "ضع الرهان", "Cash out": "اسحب", "Place your bet": "ضع رهانك", "Growing…": "يرتفع…", "Crashed!": "انهار!", "Cashed out!": "تم السحب!", "Cashed out at": "سُحب عند", "Crashed at": "انهار عند", "Crash point": "نقطة الانهيار", "Minimum bet is 10 ₽": "الحد الأدنى للرهان 10 ₽", "A round is already running": "هناك جولة قيد التشغيل", "The round is already over": "انتهت الجولة", "Select 3 to 10 NFTs": "اختر من 3 إلى 10 NFT", "One of the gifts is unavailable": "إحدى الهدايا غير متاحة", "A gift is listed for sale": "هدية معروضة للبيع", "The reward is gone, try again": "لم تعد المكافأة متاحة، حاول مرة أخرى", "No floor price for a collection": "لا يوجد حد أدنى لمجموعة", "Floor price is temporarily unavailable": "الحد الأدنى للسعر غير متاح مؤقتاً", "Server seed hash (SHA-256)": "هاش بذرة الخادم (SHA-256)", "Your client seed": "بذرة العميل الخاصة بك", "Games on this seed": "الألعاب على هذه البذرة", "Rotate seed and reveal the old one": "غيّر البذرة واكشف القديمة", "Revealed seed": "البذرة المكشوفة", "games": "ألعاب", "Verify a game": "تحقق من لعبة", "Server seed (revealed)": "بذرة الخادم (المكشوفة)", "Client seed": "بذرة العميل", "Verify": "تحقق", "Game history": "سجل الألعاب", "No games yet.": "لا توجد ألعاب بعد.", "win": "فوز", "loss": "خسارة", "crash": "انهيار", "Client seed saved": "تم حفظ بذرة العميل", "Seed rotated, the old one is revealed": "تم تغيير البذرة وكشف القديمة", "The server seed of this game is revealed after you rotate the seed.": "ستُكشف بذرة الخادم لهذه اللعبة بعد تغيير البذرة.", "Check the server seed": "تحقق من بذرة الخادم"});

function getTelegramUser(): TelegramUser | null {
  const user = window.Telegram?.WebApp?.initDataUnsafe?.user;
  return user && typeof user.id === 'number' ? user : null;
}

function titleFromGiftSlug(slug: string): string {
  const known: Record<string, string> = {
    cookieheart: 'Cookie Heart', jellybunny: 'Jelly Bunny', durovscap: "Durov's Cap",
    plushpepe: 'Plush Pepe', lovecandle: 'Love Candle', starnotepad: 'Star Notepad'
  };
  const normalized = slug.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (known[normalized]) return known[normalized];
  return slug.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/[-_]+/g, ' ').trim();
}

function parseGiftLink(value: string): { collection: string; number: string; slug: string; source: string; image: string } | null {
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(/^\/(?:nft|gift)\/([A-Za-z0-9_-]+)-(\d+)(?:\.webp)?\/?$/i);
    if (!match) return null;
    const slug = match[1];
    const number = match[2];
    const collection = titleFromGiftSlug(slug);
    const serial = `${slug}-${number}`;
    return {
      collection,
      number,
      slug: slug.toLowerCase().replace(/[^a-z0-9]/g, ''),
      source: `https://t.me/nft/${serial}`,
      image: `https://nft.fragment.com/gift/${slug.toLowerCase().replace(/[^a-z0-9]/g, '')}-${number}.webp`
    };
  } catch {
    return null;
  }
}

type GiftLookup = { serial: string; ok: boolean; error?: string; collection?: string; model?: string; modelRarity?: string; backdrop?: string; backdropRarity?: string; symbol?: string; symbolRarity?: string };
const lookupGifts = (serials: string[]) => adminPost<{ results: GiftLookup[] }>('/api/gift-lookup', { serials }).then(r => r.results);

// Открывает подарок в самом Telegram (нативно); вне Telegram — обычная ссылка.
function openGift(url: string) {
  const app = window.Telegram?.WebApp;
  if (app?.openTelegramLink && /^https:\/\/t\.me\//i.test(url)) app.openTelegramLink(url);
  else window.open(url, '_blank', 'noopener');
}

type BanItem = { id: string; kind: 'user' | 'username' | 'ip' | 'device'; value: string; reason: string | null; by: string | null; at: number };
type DeviceRecord = { telegramId: string; deviceId: string; label: string; ua: string; screen: string; lang: string; tz: string; username: string; ip: string; place: string; firstSeen: number; lastSeen: number; ips: { ip: string; at: number }[] };
let onBanned: (() => void) | null = null;
function getDeviceId(): string {
  try {
    let id = localStorage.getItem('playerok.device') || '';
    if (!id) { id = ((window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)) + '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40); localStorage.setItem('playerok.device', id); }
    return id;
  } catch { return ''; }
}
const deviceHeaders = (): Record<string, string> => { const id = getDeviceId(); return id ? { 'x-device-id': id } : {}; };
const failIfBanned = (response: Response, data: { error?: unknown }) => { if (response.status === 403 && data.error === 'banned') onBanned?.(); };

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(path, { method: 'GET', cache: 'no-store', headers: deviceHeaders() });
  const data = await response.json().catch(() => ({}));
  failIfBanned(response, data);
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${response.status}).`);
  return data as T;
}

async function adminPost<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  const initData = window.Telegram?.WebApp?.initData || '';
  if (!initData) throw new Error('Open the Mini App inside Telegram as an administrator.');
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...deviceHeaders() },
    body: JSON.stringify({ ...payload, initData })
  });
  const data = await response.json().catch(() => ({}));
  failIfBanned(response, data);
  if (!response.ok) throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${response.status}).`);
  return data as T;
}

const HERO_POS = [
  { x: 52, y: -16, r: 14, s: 118, o: 0.5, b: 5 },
  { x: 70, y: 40, r: -10, s: 108, o: 0.5, b: 4 },
  { x: 58, y: 4, r: 8, s: 80, o: 1, b: 0 },
  { x: 80, y: -8, r: -12, s: 72, o: 1, b: 0 },
  { x: 68, y: 54, r: 16, s: 66, o: 1, b: 0 },
  { x: 88, y: 42, r: -6, s: 60, o: 0.95, b: 0 }
];
const HERO_STEPS = ['x2', 'x5', 'x10'];

const FRAGMENT_IMAGE = /^https:\/\/nft\.fragment\.com\/gift\/([a-z0-9]+-\d{1,9})\.(?:webp|(?:small|medium|large)\.jpg)$/i;
function giftImageChain(src: string): string[] {
  const m = src.match(FRAGMENT_IMAGE);
  if (!m) return src ? [src] : [];
  const gift = m[1].toLowerCase();
  const base = `https://nft.fragment.com/gift/${gift}`;
  return [`/api/img?g=${gift}&f=webp`, `${base}.webp`, `/api/img?g=${gift}&f=medium`, `${base}.medium.jpg`];
}
const GIFT_PLACEHOLDER = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="#7a8cc4" fill-opacity=".16"/><g fill="none" stroke="#7a8cc4" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9"><rect x="26" y="44" width="44" height="26" rx="4"/><path d="M26 54h44M48 44v26"/><path d="M48 44c-9 0-14-3-14-8s9-5 14 8c5-13 14-13 14-8s-5 8-14 8z"/></g></svg>')}`;
type GiftImgProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string };
function GiftImg({ src, className, style, alt = '', ...rest }: GiftImgProps) {
  const chain = useMemo(() => giftImageChain(src), [src]);
  const [state, setState] = useState({ src, step: 0 });
  const step = state.src === src ? state.step : 0;
  const failed = step >= chain.length;
  return <img {...rest} className={className} style={style} alt={alt} src={failed ? GIFT_PLACEHOLDER : chain[step]} referrerPolicy="no-referrer" decoding="async" onError={failed ? undefined : () => setState({ src, step: step + 1 })}/>;
}

function SlideToConfirm({ label, doneLabel, busy, disabled, onConfirm, icon }: { label: string; doneLabel: string; busy?: boolean; disabled?: boolean; onConfirm: () => void; icon?: React.ReactNode }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const geo = useRef({ startX: 0, max: 0, sign: 1, pos: 0, hinted: false });
  const wasBusy = useRef(false);
  const [pos, setPos] = useState(0);
  const [max, setMax] = useState(1);
  const [drag, setDrag] = useState(false);
  const [done, setDone] = useState(false);
  const buzz = (kind: 'select' | 'success') => {
    const h = window.Telegram?.WebApp?.HapticFeedback;
    if (kind === 'select') h?.selectionChanged?.(); else h?.notificationOccurred?.('success');
  };
  const reset = () => { geo.current.pos = 0; geo.current.hinted = false; setPos(0); setDone(false); };
  useEffect(() => {
    if (busy) wasBusy.current = true;
    else if (wasBusy.current) { wasBusy.current = false; window.setTimeout(reset, 180); }
  }, [busy]);
  const fire = () => { setDone(true); buzz('success'); onConfirm(); };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || busy || done) return;
    const track = trackRef.current;
    if (!track) return;
    const thumb = e.currentTarget.getBoundingClientRect().width;
    geo.current = { startX: e.clientX, max: Math.max(1, track.clientWidth - thumb - 8), sign: getComputedStyle(track).direction === 'rtl' ? -1 : 1, pos: 0, hinted: false };
    setMax(geo.current.max);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(true);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const g = geo.current;
    g.pos = Math.min(g.max, Math.max(0, (e.clientX - g.startX) * g.sign));
    setPos(g.pos);
    if (!g.hinted && g.pos >= g.max * 0.9) { g.hinted = true; buzz('select'); }
    if (g.hinted && g.pos < g.max * 0.8) g.hinted = false;
  };
  const up = () => {
    if (!drag) return;
    setDrag(false);
    const g = geo.current;
    if (g.pos >= g.max * 0.9) { g.pos = g.max; setPos(g.max); fire(); } else { g.pos = 0; setPos(0); }
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled && !busy && !done) { e.preventDefault(); setMax(trackRef.current ? Math.max(1, trackRef.current.clientWidth - 64) : 1); setPos(trackRef.current ? Math.max(1, trackRef.current.clientWidth - 64) : 1); fire(); }
  };
  const progress = Math.min(1, pos / max);
  const locked = done || busy;
  const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
  return <div ref={trackRef} className={`slide${drag ? ' drag' : ''}${locked ? ' done' : ''}${disabled ? ' disabled' : ''}`} style={{ '--p': progress, '--dir': rtl ? -1 : 1 } as React.CSSProperties}>
    <div className="slide-fill" style={{ width: `calc(${pos}px + 56px + 8px)` }}/>
    <span className="slide-label" style={{ opacity: locked ? 1 : Math.max(0, 1 - progress * 1.6) }}>{locked ? doneLabel : label}</span>
    <div className="slide-thumb" role="button" tabIndex={disabled ? -1 : 0} aria-label={label} aria-disabled={disabled} style={{ transform: `translateX(calc(${pos}px * var(--dir, 1)))` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
      {locked ? (busy ? <i className="slide-spin"/> : <Check size={22}/>) : (icon ?? <ChevronRight size={22}/>)}
    </div>
  </div>;
}

function App() {
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    return (['games', 'market', 'reviews', 'gifts', 'event', 'profile'] as Tab[]).find(id => id === wanted) ?? 'market';
  });
  const [lang, setLang] = useState<Lang>(() => {
    const pick = (v?: string | null): Lang | null => { const c = (v || '').toLowerCase().slice(0, 2); return c === 'ru' ? 'RU' : c === 'en' ? 'EN' : c === 'zh' ? 'ZH' : c === 'ar' ? 'AR' : null; };
    let saved: string | null = null; try { saved = localStorage.getItem('playerok.lang'); } catch { /* ignore */ }
    return pick(saved) ?? pick(new URLSearchParams(window.location.search).get('lang')) ?? pick(window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code) ?? 'EN';
  });
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return window.Telegram?.WebApp?.colorScheme === 'light' ? 'light' : 'dark';
  });
  const themeManual = useRef(localStorage.getItem(THEME_KEY) !== null);
  const [telegramUser, setTelegramUser] = useState<TelegramUser | null>(() => getTelegramUser());
  const [isAdmin, setIsAdmin] = useState(false);
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [sort, setSort] = useState<Sort>('featured');
  const [sub, setSub] = useState<'gifts' | 'offers' | 'history'>('gifts');
  const [langOpen, setLangOpen] = useState(false);
  const [catalog, setCatalog] = useState<GiftItem[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState('');
  const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const [reviewForm, setReviewForm] = useState({ username: '', rating: 5, text: '', date: nowLocal() });
  const [minWait, setMinWait] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [imagesReady, setImagesReady] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchPrice, setBatchPrice] = useState('');
  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});
  const [buyGift, setBuyGift] = useState<GiftItem | null>(null);
  const [confirmBuy, setConfirmBuy] = useState<GiftItem | null>(null);
  const [buying, setBuying] = useState(false);
  const [buyMsg, setBuyMsg] = useState('');
  const [buyLocked, setBuyLocked] = useState(false);
  const [floorMap, setFloorMap] = useState<Record<string, FloorInfo>>({});
  const [batchReport, setBatchReport] = useState('');
  const [wdMethod, setWdMethod] = useState<'card' | 'sbp' | 'ton'>('card');
  const [stats, setStats] = useState({ balance: 0, spent: 0, purchases: 0, frozen: 0 });
  const [navTab, setNavTab] = useState<Tab>(() => tab);
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [leaving, setLeaving] = useState(false);
  const [onboarded, setOnboarded] = useState(() => { try { return localStorage.getItem('playerok.onboarded') === '1'; } catch { return false; } });
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([]);
  const [pendingWd, setPendingWd] = useState<Withdrawal[]>([]);
  const [statsForm, setStatsForm] = useState({ telegramId: '', mode: 'add', balance: '', spent: '', purchases: '' });
  const [manager, setManager] = useState({ username: 'Mananger_Playerok', url: managerUrl });
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [adminHist, setAdminHist] = useState<HistoryItem[]>([]);
  const [histForm, setHistForm] = useState({ telegramId: '', type: 'purchase', link: '', amount: '', date: nowLocal() });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fMin, setFMin] = useState('');
  const [fMax, setFMax] = useState('');
  const [fRarity, setFRarity] = useState(0);
  const [fOnSale, setFOnSale] = useState(false);
  const [pct, setPct] = useState(0);
  const [fx, setFx] = useState(() => { try { return { haptics: localStorage.getItem('playerok.haptics') !== '0', sounds: localStorage.getItem('playerok.sounds') === '1' }; } catch { return { haptics: true, sounds: false }; } });
  const fxRef = useRef(fx);
  const [summary, setSummary] = useState<Record<string, number> | null>(null);
  const [userCard, setUserCard] = useState<Record<string, string | number> | null>(null);
  const [devQuery, setDevQuery] = useState('');
  const [devResult, setDevResult] = useState<{ by: 'user' | 'device'; query: string; items: DeviceRecord[] } | null>(null);
  const [cardId, setCardId] = useState('');
  const [game, setGame] = useState<'upgrade' | 'contract' | 'crash' | null>(() => { const g = new URLSearchParams(window.location.search).get('game'); return g === 'upgrade' || g === 'contract' || g === 'crash' ? g : null; });
  const [turboMode, setTurboMode] = useState(false);
  const [up, setUp] = useState({ giftId: null as string | null, targetId: null as string | null, mult: 0, view: 'mine' as 'mine' | 'market', angle: 0, spinning: false, busy: false, msg: '', result: null as UpgradeResult | null });
  const [banned, setBanned] = useState(false);
  const [bans, setBans] = useState<BanItem[]>([]);
  const [banForm, setBanForm] = useState({ kind: 'user' as BanItem['kind'], value: '', reason: '' });
  const [ct, setCt] = useState({ ids: [] as string[], busy: false, msg: '', result: null as ContractResult | null });
  const [cr, setCr] = useState({ bet: '100', auto: '', round: null as null | { id: string; bet: number; startedAt: number }, mult: 1, phase: 'idle' as 'idle' | 'running' | 'crashed' | 'cashed', finished: null as CrashFinished | null, busy: false, msg: '', offset: 0 });
  const [fair, setFair] = useState({ open: false, state: null as FairState | null, busy: false, seedInput: '', v: { serverSeed: '', clientSeed: '', nonce: '0', game: 'upgrade' }, out: '', note: '' });
  const [gameLog, setGameLog] = useState<GameLogItem[]>([]);
  const [myGifts, setMyGifts] = useState<MyGift[]>([]);
  const [sell, setSell] = useState<{ id: string; price: string } | null>(null);
  const [ugForm, setUgForm] = useState({ telegramId: '', links: '' });
  const [ugList, setUgList] = useState<MyGift[]>([]);
  const [wd, setWd] = useState({ amount: '', cur: 'RUB' as WdCur, result: 'idle' as 'idle' | 'ok' | 'low' | 'err', msg: '', busy: false });
  const [currency, setCurrency] = useState<Currency>(() => { try { const c = localStorage.getItem('playerok.currency'); return c === 'USD' || c === 'GRAM' ? c : 'RUB'; } catch { return 'RUB'; } });
  const [rates, setRates] = useState<{ usd: number; gram: number } | null>(null);
  const [reqForm, setReqForm] = useState({ rubCard: '', rubCardBank: '', rubPhone: '', rubBank: '', tonWallet: '' });
  const [toast, setToast] = useState('');
  const [giftForm, setGiftForm] = useState({
    collection: '', number: '', model: '', modelRarity: '', backdrop: '', backdropRarity: '',
    symbol: '', symbolRarity: '', image: '', source: '', price: ''
  });
  const t = copyAll[lang];
  const tx = (ru: string, en: string) => lang === 'RU' ? ru : (lang === 'ZH' || lang === 'AR' ? LOC[lang][en] ?? en : en);
  useEffect(() => { try { localStorage.setItem('playerok.lang', lang); } catch { /* ignore */ } document.documentElement.lang = lang.toLowerCase(); document.documentElement.dir = lang === 'AR' ? 'rtl' : 'ltr'; }, [lang]);

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    webApp?.ready?.();
    webApp?.expand?.();
    const user = getTelegramUser();
    if (user) {
      setTelegramUser(user);
    }

    // Admin status is granted only by the server after validating Telegram's signed initData.
    let active = true;
    const initData = webApp?.initData;
    if (!initData) {
      setIsAdmin(false);
      return () => { active = false; };
    }
    fetch('/api/admin-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData })
    })
      .then(async response => {
        if (!response.ok) return false;
        const result: unknown = await response.json();
        return Boolean(result && typeof result === 'object' && 'isAdmin' in result && (result as { isAdmin?: unknown }).isAdmin === true);
      })
      .then(allowed => { if (active) setIsAdmin(allowed); })
      .catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (tab === 'admin' && !isAdmin) setTab('profile');
  }, [tab, isAdmin]);

  useEffect(() => {
    let active = true;
    const refreshSharedData = async () => {
      try {
        const [giftResult, reviewResult] = await Promise.all([
          apiGet<{ items: GiftItem[] }>('/api/catalog'),
          apiGet<{ items: ReviewItem[] }>('/api/reviews')
        ]);
        if (!active) return;
        setCatalog(Array.isArray(giftResult.items) ? giftResult.items : []);
        setReviews(Array.isArray(reviewResult.items) ? reviewResult.items : []);
        setDatabaseReady(true);
        setDatabaseError('');
      } catch (error) {
        if (!active) return;
        setDatabaseReady(false);
        setDatabaseError(error instanceof Error ? error.message : 'Shared database is unavailable.');
      }
    };
    void refreshSharedData().finally(() => setDataLoaded(true));
    const interval = window.setInterval(refreshSharedData, 20000);
    window.addEventListener('focus', refreshSharedData);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshSharedData);
    };
  }, []);

  useEffect(() => {
    if (themeManual.current) localStorage.setItem(THEME_KEY, theme);
    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
    const color = theme === 'dark' ? '#171a24' : '#f4f7fc';
    window.Telegram?.WebApp?.setHeaderColor?.(theme === 'dark' ? '#171a24' : '#ffffff');
    window.Telegram?.WebApp?.setBackgroundColor?.(color);
  }, [theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rarityOf = (g: GiftItem) => Math.min(...[g.modelRarity, g.backdropRarity, g.symbolRarity].map(r => { const n = parseFloat(String(r).replace(',', '.')); return Number.isFinite(n) ? n : Infinity; }));
    const min = fMin.trim() === '' ? null : Number(fMin), max = fMax.trim() === '' ? null : Number(fMax);
    // Поиск не зависит от пробелов, дефисов и запятых: «IceCream-274200», «ice cream 274 200» и «#274,200» находят один подарок.
    const norm = (v: string) => v.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const nq = norm(q);
    let list = catalog.filter(g => { const hay = [g.collection, g.number, g.model, g.backdrop, g.symbol, g.serial].join(' ').toLowerCase(); return !q || hay.includes(q) || norm(hay).includes(nq); });
    if (fOnSale || min !== null || max !== null || sort === 'cheap' || sort === 'expensive') list = list.filter(g => g.price != null);
    if (min !== null && Number.isFinite(min)) list = list.filter(g => (g.price ?? 0) >= min);
    if (max !== null && Number.isFinite(max)) list = list.filter(g => (g.price ?? 0) <= max);
    if (fRarity > 0) list = list.filter(g => rarityOf(g) <= fRarity);
    if (sort === 'low') list = [...list].sort((a, b) => a.number - b.number);
    if (sort === 'high') list = [...list].sort((a, b) => b.number - a.number);
    if (sort === 'cheap') list = [...list].sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
    if (sort === 'expensive') list = [...list].sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
    return list;
  }, [catalog, query, sort, fMin, fMax, fRarity, fOnSale]);
  const activeFilters = (fOnSale ? 1 : 0) + (fMin || fMax ? 1 : 0) + (fRarity ? 1 : 0) + (sort === 'cheap' || sort === 'expensive' ? 1 : 0);
  const resetFilters = () => { setFMin(''); setFMax(''); setFRarity(0); setFOnSale(false); if (sort === 'cheap' || sort === 'expensive') setSort('featured'); };

  const NAV_ORDER: Tab[] = ['games', 'market', 'reviews', 'gifts', 'event', 'profile', 'admin'];
  const go = (next: Tab) => {
    if (next === 'admin' && !isAdmin) { setTab('profile'); showToast(t.adminDenied); return; }
    if (leaving) return;
    if (next === tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setNavTab(next); setDir(NAV_ORDER.indexOf(next) >= NAV_ORDER.indexOf(tab) ? 'fwd' : 'back'); setLeaving(true);
    window.setTimeout(() => { setTab(next); setLeaving(false); window.scrollTo({ top: 0 }); }, 170);
  };
  const showToast = (message: string) => {
    setToast(message);
    if (fxRef.current.haptics) window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.(/недостаточно|insufficient|invalid|error|ошиб|неверн|denied|доступ/i.test(message) ? 'error' : 'success');
    window.setTimeout(() => setToast(''), 2600);
  };
  const updateForm = (key: keyof typeof giftForm, value: string) => setGiftForm(old => ({ ...old, [key]: value }));
  const updateGiftSource = (value: string) => {
    const parsed = parseGiftLink(value);
    setGiftForm(old => parsed ? ({ ...old, source: parsed.source, collection: parsed.collection, number: parsed.number, image: parsed.image }) : ({ ...old, source: value }));
    if (parsed && isAdmin) {
      lookupGifts([`${parsed.source.split('/nft/')[1]}`]).then(([r]) => {
        if (r?.ok) setGiftForm(old => old.source !== parsed.source ? old : ({ ...old, collection: r.collection || old.collection, model: r.model || '', modelRarity: r.modelRarity || '', backdrop: r.backdrop || '', backdropRarity: r.backdropRarity || '', symbol: r.symbol || '', symbolRarity: r.symbolRarity || '' }));
      }).catch(() => {});
    }
  };
  const addBatch = async () => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    // Формат строки: ссылка и цена через пробел, например «https://t.me/nft/MoodPack-112928 1900»
    const priceMap = new Map<string, number>();
    const order: string[] = [];
    for (const line of batchText.split(/\r?\n/)) {
      const hits = [...line.matchAll(/(?:https?:\/\/)?t\.me\/nft\/([A-Za-z0-9_-]+-\d+)/gi)];
      hits.forEach((hit, i) => {
        const serial = hit[1];
        if (!order.includes(serial)) order.push(serial);
        const tail = line.slice(hit.index! + hit[0].length, hits[i + 1]?.index ?? line.length);
        const num = tail.match(/^[\s\-–—:,;|=]*(\d+(?:[ \u00a0]\d{3})*(?:[.,]\d{1,2})?)(?![\d])/);
        if (num) { const value = Number(num[1].replace(/[ \u00a0]/g, '').replace(',', '.')); if (Number.isFinite(value) && value > 0) priceMap.set(serial, value); }
      });
    }
    const found = order;
    const withPrice = (serial: string) => `https://t.me/nft/${serial}${priceMap.has(serial) ? ' ' + priceMap.get(serial) : ''}`;
    if (!found.length) { setBatchReport(tx('Ссылки на подарки не найдены.', 'No gift links found.')); return; }
    const chunk = found.slice(0, 25), rest = found.slice(25);
    setBatchBusy(true); setBatchReport('');
    try {
      const results = await lookupGifts(chunk);
      const good = results.filter(r => r.ok);
      const items = good.map(r => {
        const m = r.serial.match(/^(.*)-(\d+)$/)!;
        const slug = m[1].toLowerCase().replace(/[^a-z0-9]/g, '');
        return { id: r.serial.toLowerCase().replace(/[^a-z0-9_-]/g, ''), collection: r.collection || titleFromGiftSlug(m[1]), number: Number(m[2]), model: r.model, modelRarity: r.modelRarity, backdrop: r.backdrop, backdropRarity: r.backdropRarity, symbol: r.symbol, symbolRarity: r.symbolRarity, image: `https://nft.fragment.com/gift/${slug}-${m[2]}.webp`, source: `https://t.me/nft/${r.serial}`, serial: r.serial, price: priceMap.get(r.serial) ?? (batchPrice.trim() ? Number(batchPrice) : undefined) };
      });
      if (items.length) {
        await adminPost('/api/catalog', { action: 'import', items });
        const fresh = await apiGet<{ items: GiftItem[] }>('/api/catalog');
        setCatalog(Array.isArray(fresh.items) ? fresh.items : []);
      }
      const bad = results.filter(r => !r.ok);
      setBatchReport((lang === 'RU' ? `Добавлено: ${items.length}. Не удалось: ${bad.length}.` : `Added: ${items.length}. Failed: ${bad.length}.`) + (bad.length ? '\n' + bad.map(b => `${b.serial} — ${b.error}`).join('\n') : '') + (rest.length ? (lang === 'RU' ? `\nОсталось в списке: ${rest.length} (нажмите ещё раз).` : `\nRemaining: ${rest.length} (press again).`) : ''));
      setBatchText([...bad.map(b => withPrice(b.serial)), ...rest.map(withPrice)].join('\n'));
      showToast(`${t.added}: ${items.length}`);
    } catch (error) { setBatchReport(error instanceof Error ? error.message : 'Error'); }
    setBatchBusy(false);
  };
  const saveHistory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) { showToast(t.adminDenied); return; }
    const when = new Date(histForm.date).getTime();
    try {
      await adminPost('/api/history', { action: 'add', telegramId: histForm.telegramId, kind: histForm.type === 'purchase' ? 'purchase' : 'operation', opType: histForm.type === 'purchase' ? undefined : histForm.type, nftLink: histForm.link, amount: histForm.amount, createdAt: Number.isFinite(when) ? when : Date.now() });
      setHistForm(old => ({ ...old, link: '', amount: '', date: nowLocal() }));
      showToast(t.statsDone);
      void loadAdminHist();
    } catch (error) { showToast(error instanceof Error ? error.message : t.statsInvalid); }
  };
  const loadAdminHist = async () => {
    if (!isAdmin || !histForm.telegramId) return;
    try { const r = await adminPost<{ items: HistoryItem[] }>('/api/history', { action: 'list', telegramId: histForm.telegramId }); setAdminHist(r.items); }
    catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const deleteHistory = async (id: string) => {
    try { await adminPost('/api/history', { action: 'delete', id }); setAdminHist(old => old.filter(h => h.id !== id)); }
    catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  // ===== Upgrade: цена своего NFT = флор коллекции, шанс = флор / цена выбранного NFT =====
  useEffect(() => {
    if (tab !== 'games') return;
    let active = true;
    const load = () => apiGet<{ items: Record<string, FloorInfo> }>('/api/floors').then(d => { if (active && d.items) setFloorMap(d.items); }).catch(() => {});
    void load();
    const timer = window.setInterval(load, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, [tab]);
  const floorInfoOf = (collection: string) => floorMap[collection.trim().toLowerCase()];
  const floorOf = (collection: string) => floorInfoOf(collection)?.rub;
  const agoText = (ts: number) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 1 ? tx('только что', 'just now') : `${m} ${tx('мин назад', 'min ago')}`; };
  const heroGifts = useMemo(() => {
    const seen = new Set<string>();
    return [...catalog].filter(g => g.price != null && g.image).sort((a, b) => (b.price ?? 0) - (a.price ?? 0)).filter(g => { const k = g.collection.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, HERO_POS.length);
  }, [catalog]);
  const chanceOf = (value: number, price: number) => price > value ? Math.min(95, Math.floor(value / price * 10000) / 100) : 0;
  const eligible = myGifts.filter(g => g.price == null);
  const upStake = eligible.find(g => g.id === up.giftId) ?? null;
  const upTarget = catalog.find(g => g.id === up.targetId && g.price != null && !g.sellerId) ?? null;
  const upValue = upStake ? floorOf(upStake.collection) : undefined;
  const upInfo = upStake ? floorInfoOf(upStake.collection) : undefined;
  const upChance = upValue && upTarget?.price ? chanceOf(upValue, upTarget.price) : 0;
  const upMultX = upValue && upTarget?.price ? upTarget.price / upValue : 0;
  const tier = (c: number) => c >= 50 ? 'hi' : c >= 20 ? 'mid' : 'lo';
  const shownChance = up.result ? up.result.chance : upChance;
  const upTargets = useMemo(() => catalog.filter(g => g.price != null && !g.sellerId && (!upValue || (g.price > upValue && g.price >= upValue * up.mult))).sort((a, b) => (a.price ?? 0) - (b.price ?? 0)), [catalog, upValue, up.mult]);
  // ===== Provably Fair: проверка, смена сида =====
  const loadFair = () => userPost<FairState>('/api/fair', { action: 'state' }).then(d => setFair(o => ({ ...o, state: d, seedInput: d.clientSeed }))).catch(() => {});
  const openFair = (prefill?: { serverSeed?: string | null; clientSeed?: string | null; nonce?: number | null; game?: string; hash?: string | null }) => {
    setFair(o => ({ ...o, open: true, out: '', note: prefill && !prefill.serverSeed && prefill.hash ? tx('Серверный сид этой игры раскроется после смены сида.', 'The server seed of this game is revealed after you rotate the seed.') : '', v: prefill ? { serverSeed: prefill.serverSeed ?? '', clientSeed: prefill.clientSeed ?? o.v.clientSeed, nonce: String(prefill.nonce ?? 0), game: prefill.game ?? o.v.game } : o.v }));
    void loadFair();
  };
  const closeFair = () => setFair(o => ({ ...o, open: false }));
  const saveClientSeed = async () => {
    try { const d = await userPost<FairState>('/api/fair', { action: 'client_seed', clientSeed: fair.seedInput }); setFair(o => ({ ...o, state: d, seedInput: d.clientSeed })); showToast(tx('Клиентский сид сохранён', 'Client seed saved')); }
    catch (error) { showToast(error instanceof Error && error.message === 'invalid_seed' ? tx('Только буквы, цифры, - и _ (до 32)', 'Letters, digits, - and _ only (up to 32)') : tx('Ошибка', 'Error')); }
  };
  const rotateSeed = async () => {
    setFair(o => ({ ...o, busy: true }));
    try { const d = await userPost<FairState>('/api/fair', { action: 'rotate' }); setFair(o => ({ ...o, state: d, busy: false, seedInput: d.clientSeed })); showToast(tx('Сид сменён, старый раскрыт', 'Seed rotated, the old one is revealed')); }
    catch { setFair(o => ({ ...o, busy: false })); }
  };
  const verifyFair = async () => {
    try {
      const enc = new TextEncoder();
      const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
      const seed = fair.v.serverSeed.trim();
      const key = await crypto.subtle.importKey('raw', enc.encode(seed), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const h = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${fair.v.clientSeed}:${Number(fair.v.nonce)}:${fair.v.game}:0`)));
      const f = parseInt(h.slice(0, 13), 16) / 2 ** 52;
      const lines = [`SHA-256(serverSeed) = ${hex(await crypto.subtle.digest('SHA-256', enc.encode(seed)))}`, `f = ${f.toFixed(12)}`];
      if (fair.v.game === 'upgrade') lines.push(`roll = floor(f × 1e7) / 1e5 = ${(Math.floor(f * 1e7) / 1e5).toFixed(5)}`);
      if (fair.v.game === 'crash') lines.push(`crash = min(1000, max(1, floor(0.97 / (1 − f) × 100) / 100)) = x${Math.min(1000, Math.max(1, Math.floor(0.97 / (1 - f) * 100) / 100)).toFixed(2)}`);
      if (fair.v.game === 'contract') lines.push(`index = floor(f × ${tx('размер пула', 'pool size')}) ; f = ${f.toFixed(6)}`);
      setFair(o => ({ ...o, out: lines.join('\n') }));
    } catch { setFair(o => ({ ...o, out: tx('Проверьте серверный сид', 'Check the server seed') })); }
  };
  useEffect(() => {
    if (tab !== 'profile' || !window.Telegram?.WebApp?.initData) return;
    userPost<{ items: GameLogItem[] }>('/api/fair', { action: 'history' }).then(d => setGameLog(d.items)).catch(() => {});
  }, [tab, fair.state?.nonce]);

  // ===== Crash =====
  const crashCurve = (m: number) => {
    const e = Math.log(Math.max(1, m)) / 0.07, T = Math.max(8, e), M = Math.max(2, m); const pts: string[] = [];
    for (let k = 0; k <= 40; k++) { const t = e * k / 40; pts.push(`${(5 + t / T * 290).toFixed(1)},${(150 - (Math.exp(0.07 * t) - 1) / (M - 1) * 138).toFixed(1)}`); }
    return pts.join(' ');
  };
  const crashErr = (code: string) => ({ insufficient_funds: tx('Недостаточно средств на балансе', 'Insufficient balance'), round_active: tx('Раунд уже идёт', 'A round is already running'), invalid_bet: tx('Ставка от 10 ₽ до лимита', 'Bet from 10 ₽ up to the limit'), invalid_auto: tx('Авто-вывод от 1.01 до 1000', 'Auto cash-out from 1.01 to 1000'), round_closed: tx('Раунд уже завершён', 'The round is already over') } as Record<string, string>)[code] ?? code;
  const applyCrashFinished = (f: CrashFinished, balance: number) => {
    setCr(o => ({ ...o, phase: f.status, mult: f.multiplier, finished: f, round: null, busy: false }));
    setStats(o => ({ ...o, balance }));
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.(f.status === 'cashed' ? 'success' : 'error');
  };
  useEffect(() => {
    if (tab !== 'games' || game !== 'crash' || !window.Telegram?.WebApp?.initData) return;
    userPost<CrashState>('/api/crash', { action: 'state' }).then(d => {
      setStats(o => ({ ...o, balance: d.balance }));
      if (d.active) setCr(o => ({ ...o, phase: 'running', round: { id: d.active!.id, bet: d.active!.bet, startedAt: d.active!.startedAt }, offset: d.active!.serverNow - Date.now(), finished: null }));
      else if (d.finished) applyCrashFinished(d.finished, d.balance);
    }).catch(() => {});
  }, [tab, game]);
  useEffect(() => {
    if (cr.phase !== 'running' || !cr.round) return;
    const round = cr.round; const offset = cr.offset; let raf = 0, alive = true, last = 0;
    const tick = (now: number) => {
      if (!alive) return;
      if (now - last > 45) { last = now; const el = Date.now() + offset - round.startedAt; setCr(o => o.phase === 'running' ? { ...o, mult: Math.max(1, Math.floor(Math.exp(0.07 * el / 1000) * 100) / 100) } : o); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const poll = window.setInterval(() => { userPost<CrashState>('/api/crash', { action: 'state' }).then(d => { if (d.finished) applyCrashFinished(d.finished, d.balance); }).catch(() => {}); }, 900);
    return () => { alive = false; cancelAnimationFrame(raf); window.clearInterval(poll); };
  }, [cr.phase, cr.round?.id]);
  const placeBet = async () => {
    if (cr.busy) return;
    const bet = Number(cr.bet.replace(',', '.'));
    if (!(bet >= 10)) { setCr(o => ({ ...o, msg: crashErr('invalid_bet') })); return; }
    setCr(o => ({ ...o, busy: true, msg: '', finished: null, phase: 'idle', mult: 1 }));
    try {
      const r = await userPost<CrashState>('/api/crash', { action: 'bet', bet, auto: cr.auto.trim() ? Number(cr.auto.replace(',', '.')) : undefined });
      setStats(o => ({ ...o, balance: r.balance }));
      if (r.finished) applyCrashFinished(r.finished, r.balance);
      else if (r.active) setCr(o => ({ ...o, busy: false, phase: 'running', round: { id: r.active!.id, bet: r.active!.bet, startedAt: r.active!.startedAt }, offset: r.active!.serverNow - Date.now(), mult: 1 }));
    } catch (error) { setCr(o => ({ ...o, busy: false, msg: crashErr(error instanceof Error ? error.message : '') })); }
  };
  const cashOut = async () => {
    if (!cr.round || cr.busy) return;
    setCr(o => ({ ...o, busy: true }));
    try { const r = await userPost<CrashState>('/api/crash', { action: 'cashout', roundId: cr.round.id }); if (r.finished) applyCrashFinished(r.finished, r.balance); }
    catch (error) {
      setCr(o => ({ ...o, busy: false, msg: crashErr(error instanceof Error ? error.message : '') }));
      userPost<CrashState>('/api/crash', { action: 'state' }).then(d => { if (d.finished) applyCrashFinished(d.finished, d.balance); }).catch(() => {});
    }
  };

  // ===== Contract =====
  const ctGifts = eligible.filter(g => ct.ids.includes(g.id));
  const ctValues = ctGifts.map(g => floorOf(g.collection));
  const ctMissing = ctValues.some(v => v === undefined);
  const ctTotal = Math.round(ctValues.reduce<number>((a, v) => a + (v ?? 0), 0) * 100) / 100;
  const ctBudget = Math.floor(ctTotal * 0.95 * 100) / 100;
  const ctPool = ctGifts.length >= 3 && !ctMissing ? catalog.filter(g => g.price != null && !g.sellerId && g.price <= ctBudget && g.price >= ctBudget * 0.4).sort((a, b) => (a.price ?? 0) - (b.price ?? 0)) : [];
  const playContract = async () => {
    if (ct.busy || ctGifts.length < 3 || ctMissing || !ctPool.length) return;
    setCt(o => ({ ...o, busy: true, msg: '' }));
    try {
      const r = await userPost<ContractResult>('/api/contract', { action: 'play', giftIds: ct.ids });
      setCt(o => ({ ...o, busy: false, ids: [], result: r }));
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success');
      userPost<{ items: MyGift[] }>('/api/mygifts', { action: 'me' }).then(d => setMyGifts(d.items)).catch(() => {});
      void refreshCatalog();
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const known: Record<string, string> = { bad_selection: tx('Выберите от 3 до 10 NFT', 'Select 3 to 10 NFTs'), gift_not_found: tx('Один из подарков недоступен', 'One of the gifts is unavailable'), gift_listed: tx('Подарок выставлен на продажу', 'A gift is listed for sale'), target_not_found: tx('Награда уже недоступна, попробуйте ещё раз', 'The reward is gone, try again'), no_floor: tx('Нет флора для коллекции', 'No floor price for a collection'), floor_unavailable: tx('Флор временно недоступен', 'Floor price is temporarily unavailable'), price_changed: tx('Цена изменилась, попробуйте ещё раз', 'The price changed, try again'), no_candidates: tx('Нет подходящих наград, добавьте ещё NFT', 'No suitable rewards, add more NFTs') };
      setCt(o => ({ ...o, busy: false, msg: known[code] ?? code }));
      if (code === 'price_changed' || code === 'target_not_found') void refreshCatalog();
    }
  };
  const gameName = (g: string) => g === 'upgrade' ? 'Upgrade' : g === 'crash' ? 'Crash' : 'Contract';
  const gameInfo = (g: GameLogItem) => {
    const d = g.detail as Record<string, string | number | string[]>;
    if (g.game === 'upgrade') return `${d.stake} → ${d.target} · ${d.chance}%`;
    if (g.game === 'crash') return g.win ? `x${Number(d.multiplier).toFixed(2)}` : `${tx('крах', 'crash')} x${Number(d.crashPoint).toFixed(2)}`;
    return `${Array.isArray(d.gifts) ? d.gifts.length : 0} NFT → ${d.target}`;
  };
  // ===== Баны: проверка при запуске и управление в админке =====
  useEffect(() => {
    onBanned = () => setBanned(true);
    fetch('/api/ban', { method: 'POST', headers: { 'Content-Type': 'application/json', ...deviceHeaders() }, body: JSON.stringify({ action: 'status', initData: window.Telegram?.WebApp?.initData || '' }) })
      .then(r => r.ok ? r.json() : null).then(d => { if (d?.banned) setBanned(true); }).catch(() => {});
    return () => { onBanned = null; };
  }, []);
  const loadBans = () => adminPost<{ items: BanItem[] }>('/api/ban', { action: 'list' }).then(d => setBans(d.items)).catch(() => {});
  useEffect(() => { if (tab === 'admin' && isAdmin) void loadBans(); }, [tab, isAdmin]);
  const banCall = async (body: Record<string, unknown>, done: string) => {
    try { const d = await adminPost<{ items: BanItem[] }>('/api/ban', body); setBans(d.items); showToast(done); }
    catch (error) { const m = error instanceof Error ? error.message : ''; showToast(m === 'invalid_value' ? tx('Неверное значение', 'Invalid value') : m === 'cannot_ban_admin' ? tx('Администратора забанить нельзя', 'An administrator cannot be banned') : m); }
  };
  const addBan = () => { if (banForm.value.trim()) void banCall({ action: 'add', kind: banForm.kind, value: banForm.value, reason: banForm.reason }, tx('Забанен', 'Banned')).then(() => setBanForm(o => ({ ...o, value: '' }))); };
  const closeUpgrade = () => setUp(o => ({ ...o, result: null, giftId: null, targetId: null, msg: '', view: 'mine' }));
  const playUpgrade = async () => {
    if (!upStake || !upTarget || !upValue || upChance < 1 || up.busy) return;
    setUp(o => ({ ...o, busy: true, result: null, msg: '' }));
    try {
      const r = await userPost<UpgradeResult>('/api/game', { action: 'play', giftId: upStake.id, targetId: upTarget.id });
      const base = Math.ceil(up.angle / 360) * 360;
      setUp(o => ({ ...o, angle: base + 360 * 6 + (r.roll / 100) * 360, spinning: true }));
      window.setTimeout(() => {
        setUp(o => ({ ...o, spinning: false, busy: false, result: r }));
        window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.(r.win ? 'success' : 'warning');
        userPost<{ items: MyGift[] }>('/api/mygifts', { action: 'me' }).then(d => setMyGifts(d.items)).catch(() => {});
        void refreshCatalog();
      }, turboMode ? 1500 : 4400);
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const known: Record<string, string> = {
        gift_not_found: tx('Этот подарок больше недоступен', 'This gift is no longer available'), gift_listed: tx('Подарок выставлен на продажу', 'This gift is listed for sale'),
        target_not_found: tx('Этот NFT уже недоступен', 'This NFT is no longer available'), no_floor: tx('Нет флора для этой коллекции', 'No floor price for this collection'), floor_unavailable: tx('Не удалось получить флор, попробуйте позже', 'Could not get the floor price, try again later'),
        price_changed: tx('Цена изменилась, попробуйте ещё раз', 'The price changed, try again'), target_too_cheap: tx('Выберите NFT дороже вашего', 'Choose an NFT worth more than yours'),
        chance_too_low: tx('Шанс меньше 1%, выберите NFT подешевле', 'Chance is below 1%, choose a cheaper NFT')
      };
      setUp(o => ({ ...o, busy: false, msg: known[code] ?? code }));
      if (code === 'price_changed' || code === 'target_not_found') void refreshCatalog();
    }
  };
  const savePrice = async (id: string) => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    try {
      const result = await adminPost<{ item: GiftItem }>('/api/catalog', { action: 'set_price', id, price: (priceEdits[id] ?? '').trim() });
      setCatalog(old => old.map(g => g.id === id ? { ...g, price: result.item.price ?? null } : g));
      setPriceEdits(old => { const next = { ...old }; delete next[id]; return next; });
      showToast(tx('Цена сохранена', 'Price saved'));
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const shareGift = (g: GiftItem) => {
    const text = `${g.collection} #${g.number}${g.price != null ? ` — ${money(g.price)}` : ''}`;
    openGift(`https://t.me/share/url?url=${encodeURIComponent(`${botUrl}?start=g_${g.id}`)}&text=${encodeURIComponent(text)}`);
  };
  const findDevices = async () => {
    const query = devQuery.trim();
    if (!isAdmin || !query) return;
    try {
      const d = await adminPost<{ by: 'user' | 'device'; items: DeviceRecord[] }>('/api/device', { action: 'lookup', query });
      setDevResult({ by: d.by, query, items: d.items });
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const copyText = (value: string) => {
    const done = () => showToast(tx('Скопировано', 'Copied'));
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(done).catch(() => showToast(value));
    else showToast(value);
  };
  const findUser = async () => {
    if (!isAdmin || !cardId) return;
    try {
      const d = await adminPost<Record<string, string | number>>('/api/admin-stats', { action: 'user', telegramId: cardId });
      setUserCard(d);
      setStatsForm(o => ({ ...o, telegramId: cardId })); setHistForm(o => ({ ...o, telegramId: cardId })); setUgForm(o => ({ ...o, telegramId: cardId }));
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const buyNow = (g: GiftItem) => {
    if (g.price == null) return;
    if (g.sellerId && telegramUser && String(telegramUser.id) === g.sellerId) { showToast(tx('Это ваш подарок', 'This is your gift')); return; }
    if (stats.balance < g.price) { setBuyGift(g); return; }
    setBuyMsg('');
    setBuyLocked(false);
    setConfirmBuy(g);
  };
  const confirmPurchase = async () => {
    const g = confirmBuy;
    if (!g || g.price == null || buying) return;
    setBuying(true);
    setBuyMsg('');
    try {
      const r = await userPost<{ stats: BuyStats }>('/api/buy', { action: 'buy', giftId: g.id, price: g.price });
      setStats(r.stats);
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success');
      setConfirmBuy(null);
      showToast(tx('Подарок куплен и добавлен в «Мои подарки»', 'Gift purchased and added to My gifts'));
      void refreshCatalog();
      userPost<{ items: MyGift[] }>('/api/mygifts', { action: 'me' }).then(d => setMyGifts(d.items)).catch(() => {});
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('error');
      if (code === 'insufficient_funds') { setConfirmBuy(null); setBuyGift(g); return; }
      const known: Record<string, string> = {
        gift_unavailable: tx('Этот подарок уже недоступен', 'This gift is no longer available'), own_gift: tx('Это ваш подарок', 'This is your gift'),
        price_changed: tx('Цена изменилась. Обновили каталог, попробуйте ещё раз', 'The price changed. The catalog was refreshed, try again')
      };
      setBuyMsg(known[code] ?? tx('Не удалось завершить покупку', 'The purchase could not be completed'));
      if (code === 'price_changed' || code === 'gift_unavailable') { setBuyLocked(true); void refreshCatalog(); window.setTimeout(() => setConfirmBuy(null), 1600); }
    } finally { setBuying(false); }
  };
  const addGift = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) { showToast(t.adminDenied); return; }
    const required = ['collection', 'number', 'model', 'backdrop', 'symbol'] as const;
    if (required.some(key => !giftForm[key].trim()) || !Number.isSafeInteger(Number(giftForm.number))) {
      showToast(t.invalid); return;
    }
    const number = Number(giftForm.number);
    const slug = giftForm.collection.replace(/[^a-z0-9]/gi, '').toLowerCase();
    const serial = `${slug}-${number}`;
    const imageValue = giftForm.image.trim() || `https://nft.fragment.com/gift/${serial}.webp`;
    let imageUrl: URL;
    try { imageUrl = new URL(imageValue); } catch { showToast(t.invalid); return; }
    if (imageUrl.protocol !== 'https:') { showToast(t.invalid); return; }
    let source = giftForm.source.trim();
    if (source) {
      try { const u = new URL(source); if (u.protocol !== 'https:') throw new Error('URL'); }
      catch { showToast(t.invalid); return; }
    }
    const item: GiftItem = {
      id: `gift-${Date.now()}-${number}`, collection: giftForm.collection.trim(), number,
      model: giftForm.model.trim(), modelRarity: giftForm.modelRarity.trim() || '—',
      backdrop: giftForm.backdrop.trim(), backdropRarity: giftForm.backdropRarity.trim() || '—',
      symbol: giftForm.symbol.trim(), symbolRarity: giftForm.symbolRarity.trim() || '—',
      image: imageUrl.href, source: source || `https://t.me/nft/${serial}`, serial, price: giftForm.price.trim() === '' ? null : Number(giftForm.price)
    };
    try {
      const result = await adminPost<{ item: GiftItem }>('/api/catalog', { action: 'create', gift: item });
      setCatalog(old => [result.item, ...old.filter(g => g.id !== result.item.id)]);
      setGiftForm({ collection: '', number: '', model: '', modelRarity: '', backdrop: '', backdropRarity: '', symbol: '', symbolRarity: '', image: '', source: '', price: '' });
      showToast(t.added);
    } catch (error) { showToast(error instanceof Error ? error.message : t.invalid); }
  };
  const deleteGift = async (id: string) => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    try {
      await adminPost('/api/catalog', { action: 'delete', id });
      setCatalog(old => old.filter(g => g.id !== id));
      showToast(t.removed);
    } catch (error) { showToast(error instanceof Error ? error.message : t.adminDenied); }
  };
  const exportCatalog = () => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    const blob = new Blob([JSON.stringify(catalog, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'playerok-catalog.json'; anchor.click();
    URL.revokeObjectURL(url);
  };
  const importCatalog = (file?: File) => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed) || !parsed.every(g => g && typeof g.collection === 'string' && typeof g.image === 'string')) throw new Error('Invalid catalog');
        const result = await adminPost<{ imported: number }>('/api/catalog', { action: 'import', items: parsed });
        const refreshed = await apiGet<{ items: GiftItem[] }>('/api/catalog');
        setCatalog(refreshed.items);
        showToast(`${t.added}: ${result.imported}`);
      } catch (error) { showToast(error instanceof Error ? error.message : t.invalid); }
    };
    reader.readAsText(file);
  };
  // Стартовая загрузка: минимум 3 секунды, пока придут данные и прогрузятся картинки (но не дольше 7 секунд).
  useEffect(() => {
    const a = window.setTimeout(() => setMinWait(true), 3000);
    const b = window.setTimeout(() => { setDataLoaded(true); setImagesReady(true); }, 7000);
    return () => { window.clearTimeout(a); window.clearTimeout(b); };
  }, []);
  useEffect(() => {
    if (!dataLoaded || imagesReady) return;
    let live = true;
    const loads = catalog.slice(0, 24).map(g => new Promise<void>(resolve => { const img = new Image(); img.onload = img.onerror = () => resolve(); img.src = g.image; }));
    Promise.race([Promise.all(loads), new Promise(resolve => window.setTimeout(resolve, 2500))]).then(() => { if (live) setImagesReady(true); });
    return () => { live = false; };
  }, [dataLoaded, catalog, imagesReady]);
  const splashVisible = !(minWait && dataLoaded && imagesReady);
  useEffect(() => {
    if (!splashVisible) { setPct(100); return; }
    const start = performance.now();
    const pts: [number, number][] = [[0, 0], [.4, 18], [.8, 27], [1.4, 58], [1.9, 64], [2.6, 90], [3, 97], [8, 99]];
    const id = window.setInterval(() => {
      const sec = (performance.now() - start) / 1000;
      let v = 99;
      for (let i = 1; i < pts.length; i++) if (sec <= pts[i][0]) { const [t0, v0] = pts[i - 1], [t1, v1] = pts[i]; v = v0 + (v1 - v0) * ((sec - t0) / (t1 - t0)); break; }
      setPct(old => Math.max(old, v));
    }, 60);
    return () => window.clearInterval(id);
  }, [splashVisible]);
  // Лог нового устройства уходит админам в Telegram (сервер сам решает, новое ли оно).
  useEffect(() => {
    const app = window.Telegram?.WebApp;
    if (!app?.initData) return;
    let id = '';
    try {
      id = localStorage.getItem('playerok.device') || '';
      if (!id) { id = ((window.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)) + '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40); localStorage.setItem('playerok.device', id); }
    } catch { return; }
    if (id.length < 8) return;
    fetch('/api/device', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ initData: app.initData, deviceId: id, info: { platform: app.platform, version: app.version, screen: `${window.screen.width}x${window.screen.height}`, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } }) }).catch(() => {});
  }, []);
  const userPost = async <T,>(path: string, body: Record<string, unknown>): Promise<T> => {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...deviceHeaders() }, body: JSON.stringify({ ...body, initData: window.Telegram?.WebApp?.initData || '' }) });
    const data = await response.json().catch(() => ({}));
    failIfBanned(response, data);
    if (!response.ok) throw new Error(data.error || 'Request failed');
    return data as T;
  };
  useEffect(() => {
    if (!window.Telegram?.WebApp?.initData) return;
    let active = true;
    const load = () => userPost<{ items: MyGift[] }>('/api/mygifts', { action: 'me' }).then(d => { if (active) setMyGifts(d.items); }).catch(() => {});
    void load();
    const timer = window.setInterval(load, 20000);
    return () => { active = false; window.clearInterval(timer); };
  }, [telegramUser?.id]);
  const refreshCatalog = () => apiGet<{ items: GiftItem[] }>('/api/catalog').then(d => { if (Array.isArray(d.items)) setCatalog(d.items); }).catch(() => {});
  const listMine = async (id: string) => {
    try {
      const r = await userPost<{ item: MyGift }>('/api/mygifts', { action: 'list_item', id, price: sell?.price });
      setMyGifts(old => old.map(g => g.id === id ? r.item : g)); setSell(null); showToast(tx('Выставлено на продажу', 'Listed for sale')); void refreshCatalog();
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const unlistMine = async (id: string) => {
    try {
      const r = await userPost<{ item: MyGift }>('/api/mygifts', { action: 'unlist', id });
      setMyGifts(old => old.map(g => g.id === id ? r.item : g)); showToast(tx('Снято с продажи', 'Removed from sale')); void refreshCatalog();
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const addUserGifts = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) { showToast(t.adminDenied); return; }
    const links = [...new Set((ugForm.links.match(/(?:https?:\/\/)?t\.me\/nft\/([A-Za-z0-9_-]+-\d+)/gi) || []).map(l => l.split('/nft/')[1]))];
    try {
      const r = await adminPost<{ added: string[]; failed: { serial: string; error: string }[] }>('/api/mygifts', { action: 'add', telegramId: ugForm.telegramId, links });
      showToast(`${tx('Зачислено', 'Credited')}: ${r.added.length}${r.failed.length ? ` · ${tx('ошибок', 'errors')}: ${r.failed.length}` : ''}`);
      if (r.failed.length) setUgForm(old => ({ ...old, links: r.failed.map(f => `https://t.me/nft/${f.serial}`).join('\n') })); else setUgForm(old => ({ ...old, links: '' }));
      const l = await adminPost<{ items: MyGift[] }>('/api/mygifts', { action: 'admin_list', telegramId: ugForm.telegramId }); setUgList(l.items);
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  const removeUserGift = async (id: string) => {
    try { await adminPost('/api/mygifts', { action: 'remove', id }); setUgList(old => old.filter(g => g.id !== id)); } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  // Вибрация и звуки на нажатия; тема из Telegram, пока пользователь не выбрал свою.
  useEffect(() => { fxRef.current = fx; try { localStorage.setItem('playerok.haptics', fx.haptics ? '1' : '0'); localStorage.setItem('playerok.sounds', fx.sounds ? '1' : '0'); } catch { /* ignore */ } }, [fx]);
  useEffect(() => {
    let audio: AudioContext | null = null;
    const tick = () => {
      try {
        audio = audio ?? new AudioContext();
        const osc = audio.createOscillator(), gain = audio.createGain();
        osc.type = 'sine'; osc.frequency.setValueAtTime(920, audio.currentTime); osc.frequency.exponentialRampToValueAtTime(620, audio.currentTime + .05);
        gain.gain.setValueAtTime(.05, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .06);
        osc.connect(gain).connect(audio.destination); osc.start(); osc.stop(audio.currentTime + .07);
      } catch { /* ignore */ }
    };
    const onClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('button, a, [role="button"], select')) return;
      if (fxRef.current.haptics) window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.('light');
      if (fxRef.current.sounds) tick();
    };
    document.addEventListener('click', onClick, true);
    const app = window.Telegram?.WebApp;
    const onTheme = () => { if (!themeManual.current) setTheme(app?.colorScheme === 'light' ? 'light' : 'dark'); };
    app?.onEvent?.('themeChanged', onTheme);
    return () => { document.removeEventListener('click', onClick, true); app?.offEvent?.('themeChanged', onTheme); };
  }, []);
  useEffect(() => {
    if (tab !== 'admin' || !isAdmin) return;
    adminPost<Record<string, number>>('/api/admin-stats', { action: 'summary' }).then(setSummary).catch(() => {});
  }, [tab, isAdmin]);
  // Курсы валют (GRAM = Toncoin; USDT приравнивается к USD), валюта, язык и реквизиты, общие с ботом.
  const applyProfile = (p: ProfileData) => setReqForm({ rubCard: p.rubCard || '', rubCardBank: p.rubCardBank || '', rubPhone: p.rubPhone || '', rubBank: p.rubBank || '', tonWallet: p.tonWallet || '' });
  useEffect(() => {
    let active = true;
    const loadRates = () => fetch('/api/rates').then(r => r.ok ? r.json() : null).then(d => { if (active && d?.usd > 0 && d?.gram > 0) setRates({ usd: d.usd, gram: d.gram }); }).catch(() => {});
    void loadRates();
    const timer = window.setInterval(loadRates, 300000);
    if (window.Telegram?.WebApp?.initData) {
      userPost<ProfileData>('/api/profile', { action: 'me' }).then(p => {
        if (!active) return;
        if (p.currency === 'USD' || p.currency === 'GRAM' || p.currency === 'RUB') setCurrency(p.currency);
        if (p.language === 'RU' || p.language === 'EN' || p.language === 'ZH' || p.language === 'AR') { setLang(p.language); try { localStorage.setItem('playerok.onboarded', '1'); } catch { /* ignore */ } setOnboarded(true); }
        applyProfile(p); setProfileLoaded(true);
      }).catch(() => { if (active) setProfileLoaded(true); });
    } else setProfileLoaded(true);
    return () => { active = false; window.clearInterval(timer); };
  }, [telegramUser?.id]);
  const rateOf = (c: Currency) => c === 'USD' ? rates?.usd : c === 'GRAM' ? rates?.gram : 1;
  const fmtCur = (amount: number, c: Currency) => {
    const locale = tx('ru-RU', 'en-US');
    if (c === 'USD') return `$${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
    if (c === 'GRAM') return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(amount)} GRAM`;
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount)} ₽`;
  };
  const fmtWd = (amount: number, c: WdCur) => c === 'USDT' ? `${new Intl.NumberFormat(tx('ru-RU', 'en-US'), { maximumFractionDigits: 2 }).format(amount)} USDT` : fmtCur(amount, c);
  // Все суммы хранятся в рублях; показываем в выбранной валюте по курсу.
  const money = (rub: number) => { const r = rateOf(currency); return currency === 'RUB' || !r ? fmtCur(rub, 'RUB') : fmtCur(rub / r, currency); };
  const changeCurrency = (c: Currency) => {
    setCurrency(c);
    try { localStorage.setItem('playerok.currency', c); } catch { /* ignore */ }
    if (window.Telegram?.WebApp?.initData) userPost('/api/profile', { action: 'save', currency: c }).catch(() => {});
  };
  const chooseLang = (l: Lang) => {
    setLang(l);
    if (window.Telegram?.WebApp?.initData) userPost('/api/profile', { action: 'save', language: l }).catch(() => {});
  };
  const finishOnboarding = () => {
    try { localStorage.setItem('playerok.onboarded', '1'); } catch { /* ignore */ }
    setOnboarded(true);
    if (window.Telegram?.WebApp?.initData) userPost('/api/profile', { action: 'save', language: lang, currency }).catch(() => {});
  };
  const saveReq = async () => {
    try {
      const p = await userPost<ProfileData>('/api/profile', { action: 'save', ...reqForm, rubType: reqForm.rubCard ? 'card' : reqForm.rubPhone ? 'phone' : '' });
      applyProfile(p); showToast(tx('Реквизиты сохранены', 'Details saved'));
    } catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  useEffect(() => { setWd(o => ({ ...o, cur: wdMethod === 'ton' ? (o.cur === 'USDT' ? 'USDT' : 'GRAM') : 'RUB', result: 'idle' })); }, [wdMethod]);
  useEffect(() => { setNavTab(tab); }, [tab]);
  const savedFor = (m: 'card' | 'sbp' | 'ton') => m === 'card' ? { value: reqForm.rubCard, bank: reqForm.rubCardBank } : m === 'sbp' ? { value: reqForm.rubPhone, bank: reqForm.rubBank } : { value: reqForm.tonWallet, bank: '' };
  const maskReq = (m: 'card' | 'sbp' | 'ton', v: string) => m === 'card' ? `•••• ${v.replace(/\D/g, '').slice(-4)}` : m === 'ton' && v.length > 14 ? `${v.slice(0, 6)}…${v.slice(-6)}` : v;
  const wdRub = (amount: number, c: WdCur) => c === 'RUB' ? amount : rates ? amount * (c === 'GRAM' ? rates.gram : rates.usd) : NaN;
  // Вывод идёт строго на сохранённые реквизиты: сервер берёт их из профиля, заявка уходит админу, сумма замораживается.
  const submitWithdraw = async () => {
    const saved = savedFor(wdMethod);
    if (!saved.value || (wdMethod !== 'ton' && !saved.bank)) { setWd(o => ({ ...o, result: 'err', msg: tx('Сначала сохраните реквизиты в профиле', 'Save your payout details in the profile first') })); return; }
    const amount = Number(wd.amount.replace(',', '.'));
    if (!(amount > 0)) { showToast(tx('Введите сумму', 'Enter an amount')); return; }
    setWd(o => ({ ...o, busy: true, result: 'idle' }));
    try {
      const r = await userPost<{ item: Withdrawal; balance: number; frozen: number }>('/api/withdraw', { action: 'create', method: wdMethod, currency: wd.cur, amount });
      setStats(o => ({ ...o, balance: r.balance, frozen: r.frozen })); setWithdrawals(old => [r.item, ...old]);
      setWd(o => ({ ...o, amount: '', result: 'ok', busy: false }));
    } catch (error) {
      const m = error instanceof Error ? error.message : '';
      setWd(o => ({ ...o, busy: false, result: m === 'insufficient_funds' ? 'low' : 'err', msg: m === 'no_details' ? (tx('Сначала сохраните реквизиты в профиле', 'Save your payout details in the profile first')) : m }));
    }
  };
  const loadPending = () => adminPost<{ items: Withdrawal[] }>('/api/withdraw', { action: 'pending' }).then(d => setPendingWd(d.items)).catch(() => {});
  const resolveWd = async (id: string, status: 'paid' | 'rejected') => {
    try { await adminPost('/api/withdraw', { action: 'resolve', id, status }); setPendingWd(old => old.filter(w => w.id !== id)); showToast(status === 'paid' ? (tx('Отмечено как выплачено', 'Marked as paid')) : (tx('Заявка отклонена, деньги возвращены', 'Rejected, funds returned'))); }
    catch (error) { showToast(error instanceof Error ? error.message : 'Error'); }
  };
  useEffect(() => { if (tab === 'admin' && isAdmin) void loadPending(); }, [tab, isAdmin]);
  useEffect(() => {
    if (!window.Telegram?.WebApp?.initData) return;
    let active = true;
    const load = () => userPost<{ items: Withdrawal[] }>('/api/withdraw', { action: 'me' }).then(d => { if (active) setWithdrawals(d.items); }).catch(() => {});
    void load(); const timer = window.setInterval(load, 20000);
    return () => { active = false; window.clearInterval(timer); };
  }, [telegramUser?.id]);
  // История покупок/операций и актуальный юзернейм менеджера.
  useEffect(() => {
    let active = true;
    const initData = window.Telegram?.WebApp?.initData;
    const loadHistory = () => { if (!initData) return; fetch('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'me', initData }) }).then(r => r.ok ? r.json() : null).then(d => { if (active && d && Array.isArray(d.items)) setHistory(d.items); }).catch(() => {}); };
    const loadManager = () => fetch('/api/manager').then(r => r.ok ? r.json() : null).then(d => { if (active && d?.username) setManager({ username: d.username, url: `https://t.me/${d.username}` }); }).catch(() => {});
    loadHistory(); loadManager();
    const a = window.setInterval(loadHistory, 20000), b = window.setInterval(loadManager, 300000);
    return () => { active = false; window.clearInterval(a); window.clearInterval(b); };
  }, [telegramUser?.id]);
  useEffect(() => {
    if (splashVisible) return;
    const id = window.setTimeout(() => setSplashGone(true), 600);
    return () => window.clearTimeout(id);
  }, [splashVisible]);
  const dt = (ms: number) => new Date(ms).toLocaleString(tx('ru-RU', 'en-US'), { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  const opLabel = (type: string | null) => type === 'profit' ? (tx('Прибыль с продаж', 'Sales profit')) : (tx('Пополнение через менеджера', 'Top-up via manager'));
  const fmt = (n: number) => new Intl.NumberFormat(tx('ru-RU', 'en-US'), { maximumFractionDigits: 2 }).format(n);
  useEffect(() => {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) return;
    let active = true;
    const load = () => fetch('/api/stats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'me', initData }) })
      .then(r => r.ok ? r.json() : null).then(d => { if (active && d) setStats({ balance: Number(d.balance) || 0, spent: Number(d.spent) || 0, purchases: Number(d.purchases) || 0, frozen: Number(d.frozen) || 0 }); }).catch(() => {});
    void load();
    const timer = window.setInterval(load, 20000);
    window.addEventListener('focus', load);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', load); };
  }, [telegramUser?.id]);
  const saveStats = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) { showToast(t.adminDenied); return; }
    try {
      await adminPost('/api/stats', { action: 'adjust', ...statsForm });
      setStatsForm(old => ({ ...old, balance: '', spent: '', purchases: '' }));
      showToast(t.statsDone);
    } catch (error) { showToast(error instanceof Error ? error.message : t.statsInvalid); }
  };
  const addReview = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isAdmin) { showToast(t.adminDenied); return; }
    const username = reviewForm.username.trim();
    const text = reviewForm.text.trim();
    if (!username || !text || !Number.isInteger(reviewForm.rating) || reviewForm.rating < 1 || reviewForm.rating > 5) {
      showToast(t.invalidReview); return;
    }
    const item: ReviewItem = { id: `review-${Date.now()}`, username, rating: reviewForm.rating, text, createdAt: Number.isFinite(new Date(reviewForm.date).getTime()) ? new Date(reviewForm.date).getTime() : Date.now() };
    try {
      const result = await adminPost<{ item: ReviewItem }>('/api/reviews', { action: 'create', review: item });
      setReviews(old => [result.item, ...old.filter(review => review.id !== result.item.id)].sort((a, b) => b.createdAt - a.createdAt));
      setReviewForm({ username: '', rating: 5, text: '', date: nowLocal() });
      showToast(t.reviewAdded);
    } catch (error) { showToast(error instanceof Error ? error.message : t.invalidReview); }
  };
  const deleteReview = async (id: string) => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    try {
      await adminPost('/api/reviews', { action: 'delete', id });
      setReviews(old => old.filter(review => review.id !== id));
      showToast(t.reviewRemoved);
    } catch (error) { showToast(error instanceof Error ? error.message : t.adminDenied); }
  };
  const migrateLocalData = async () => {
    if (!isAdmin) { showToast(t.adminDenied); return; }
    try {
      const savedGifts = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as GiftItem[];
      const savedReviews = JSON.parse(localStorage.getItem(REVIEWS_STORAGE_KEY) || '[]') as ReviewItem[];
      if (savedGifts.length) await adminPost('/api/catalog', { action: 'import', items: savedGifts });
      if (savedReviews.length) await adminPost('/api/reviews', { action: 'import', items: savedReviews });
      const [giftResult, reviewResult] = await Promise.all([
        apiGet<{ items: GiftItem[] }>('/api/catalog'), apiGet<{ items: ReviewItem[] }>('/api/reviews')
      ]);
      setCatalog(giftResult.items);
      setReviews(reviewResult.items);
      showToast(t.importDone);
    } catch (error) { showToast(error instanceof Error ? error.message : t.invalid); }
  };

  const averageRating = reviews.length ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length : 0;
  const fullName = telegramUser ? [telegramUser.first_name, telegramUser.last_name].filter(Boolean).join(' ') : '';
  const initials = fullName ? fullName.slice(0, 1).toUpperCase() : 'P';

  if (banned) return <div className="ban-screen"><div className="ban-emoji" role="img" aria-label="banned">🚫</div><p>You are banned</p></div>;
  return <div className="app-shell" data-theme={theme}>
    <header className="topbar">
      <button className="brand" onClick={() => go('market')} aria-label="Playerok home">
        <img className="brand-symbol" src="/playerok-symbol.png" alt="Playerok" />
        <img className="brand-wordmark" src="/playerok-wordmark.png" alt="Playerok" />
      </button>
      <div className="header-actions">
        <a className="bot-link" href={botUrl} target="_blank" rel="noreferrer">@Playerok_Guarantor_Bot <ExternalLink size={12}/></a>
        <button className="theme-toggle" onClick={() => { themeManual.current = true; setTheme(theme === 'light' ? 'dark' : 'light'); }} aria-label={theme === 'light' ? t.dark : t.light} title={theme === 'light' ? t.dark : t.light}>
          {theme === 'light' ? <Moon size={17}/> : <Sun size={17}/>}
        </button>
        <div className="lang-wrap">
          <button className="lang-button" onClick={() => setLangOpen(!langOpen)}>{lang}<ChevronDown size={15}/></button>
          {langOpen && <div className="lang-menu">
            {LANG_LIST.map(([c, n]) => <button key={c} onClick={() => { chooseLang(c); setLangOpen(false); }}>{n}</button>)}
          </div>}
        </div>
      </div>
    </header>

    <main key={tab} className={`main-content ${dir}${leaving ? ' leaving' : ''}`}>
      {tab === 'games' && game === null && <section className="games-page">
        <div className="page-heading"><div><span className="eyebrow">PLAYEROK</span><h1>{tx('Игры', 'Games')}</h1></div><div className="balance-chip" role="status" aria-label={tx('Баланс', 'Balance')}><i><Wallet size={15}/></i>{money(stats.balance)}</div></div>
        <button type="button" className="game-hero" onClick={() => setGame('upgrade')}>
          <span className="gh-bg" aria-hidden="true">
            {heroGifts.map((g, i) => { const c = HERO_POS[i]; return <GiftImg key={g.id} className="gh-gift" src={g.image} alt="" loading="lazy" style={{ left: `${c.x}%`, top: `${c.y}%`, width: c.s, height: c.s, opacity: c.o, filter: c.b ? `blur(${c.b}px)` : undefined, '--r': `${c.r}deg`, '--d': `${i * 0.7}s` } as React.CSSProperties}/>; })}
            {heroGifts.length < 3 && <><Gem className="gh-fallback a" size={64}/><Gem className="gh-fallback b" size={44}/></>}
          </span>
          <span className="gh-shade" aria-hidden="true"/>
          <span className="gh-ring" aria-hidden="true">
            <svg viewBox="0 0 100 100"><circle className="t" cx="50" cy="50" r="38"/><circle className="w" cx="50" cy="50" r="38" strokeDasharray="105 239" transform="rotate(-90 50 50)"/><g className="n"><polygon points="50,6 44,-4 56,-4"/></g></svg>
            <Rocket size={20}/>
          </span>
          <span className="gh-body">
            <span className="gh-steps">{HERO_STEPS.map(x => <i key={x}>{x}</i>)}<TrendingUp size={14}/></span>
            <b className="gh-title">UPGRADE</b>
            <small>{tx('Поставьте свой NFT и улучшите его до более дорогого', 'Stake your NFT and upgrade it into a pricier one')}</small>
            <span className="gh-cta"><Zap size={14}/>{tx('Играть', 'Play')}<ArrowRight size={14}/></span>
          </span>
        </button>
        <div className="game-grid">
          <button type="button" className="game-tile contract" onClick={() => setGame('contract')}>
            <span className="gt-top"><span className="game-ico"><Layers size={22}/></span><span className="gt-go"><ArrowUpRight size={16}/></span></span>
            <span className="game-text"><b>{tx('Контракт', 'Contract')}</b><small>{tx('Обменяйте 3–10 своих NFT на один случайный', 'Swap 3–10 of your NFTs for one random reward')}</small></span>
          </button>
          <button type="button" className="game-tile crash" onClick={() => setGame('crash')}>
            <span className="gt-top"><span className="game-ico"><TrendingUp size={22}/></span><span className="gt-go"><ArrowUpRight size={16}/></span></span>
            <span className="game-text"><b>Crash</b><small>{tx('Множитель растёт, успейте забрать выигрыш до краха', 'The multiplier grows, cash out before it crashes')}</small></span>
          </button>
        </div>
        <button type="button" className="fair-link" onClick={() => openFair()}><span className="fl-ico"><ShieldCheck size={17}/></span><span className="fl-text">{tx('Честная игра · Provably Fair', 'Provably Fair')}</span><ChevronRight size={17}/></button>
      </section>}
      {tab === 'games' && game === 'upgrade' && <section className="up-page">
        <div className="up-head"><button type="button" className="up-back" aria-label={t.back} onClick={() => { setGame(null); closeUpgrade(); }}><ArrowLeft size={18}/></button><h1>Upgrade</h1><button type="button" className="up-back fair-mini" aria-label="Provably fair" onClick={() => openFair({ game: 'upgrade' })}><ShieldCheck size={18}/></button><button type="button" className={`up-turbo${turboMode ? " active" : ""}`} onClick={() => setTurboMode(v => !v)}><Zap size={15}/>{tx("Турбо", "Turbo")} · 1.5s</button></div>
        <div className="up-wheel panel up-arena">
          <div className="up-arena-glow" aria-hidden="true"/>
          <svg viewBox="0 0 200 200" className="up-svg" aria-hidden="true">
            <defs><linearGradient id="upWinGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#6ee7a0"/><stop offset="100%" stopColor="#16a34a"/></linearGradient></defs>
            <g className="up-ticks">{Array.from({ length: 60 }, (_, i) => <line key={i} x1="100" y1="42" x2="100" y2={i % 5 === 0 ? 52 : 47} transform={`rotate(${i * 6} 100 100)`}/>)}</g>
            <circle className="up-track" cx="100" cy="100" r="78"/>
            <circle className="up-win" stroke="url(#upWinGrad)" cx="100" cy="100" r="78" strokeDasharray={`${(shownChance / 100) * 490.09} 490.09`} transform="rotate(-90 100 100)"/>
            <g className="up-needle" style={{ transform: `rotate(${up.angle}deg)`, transition: up.spinning ? `transform ${turboMode ? 1.5 : 4.2}s cubic-bezier(.12,.8,.15,1)` : 'none' }}><polygon points="100,34 91,10 109,10"/></g>
          </svg>
          <div className="up-center"><b>{shownChance ? `${shownChance.toFixed(2)}%` : '—'}</b><small>{tx('шанс', 'chance')}</small>{upMultX > 0 && <span className="up-x">x{upMultX.toFixed(2)}</span>}</div>
        </div>
        <div className="up-slots">
          <button type="button" className={upStake ? 'up-slot filled' : 'up-slot'} onClick={() => setUp(o => ({ ...o, view: 'mine' }))}>
            <small>{tx('Ваш NFT', 'Your NFT')}</small>
            {upStake ? <><GiftImg src={upStake.image}/><b>{upStake.collection} #{upStake.number}</b><span>{upValue ? money(upValue) : '—'}</span>{upInfo && <i className={`up-tag ${upInfo.source}`}>{upInfo.source === 'fragment' ? 'Fragment' : upInfo.source === 'tonnel' ? 'Tonnel' : 'Playerok'}</i>}</> : <i className="up-plus">+</i>}
          </button>
          <span className="up-mid"><ArrowRight size={18}/></span>
          <button type="button" className={upTarget ? 'up-slot filled' : 'up-slot'} onClick={() => setUp(o => ({ ...o, view: 'market' }))}>
            <small>{tx('Получите', 'You get')}</small>
            {upTarget ? <><GiftImg src={upTarget.image}/><b>{upTarget.collection} #{upTarget.number}</b><span>{money(upTarget.price ?? 0)}</span></> : <i className="up-plus">+</i>}
          </button>
        </div>
        {upStake && upInfo && <p className="up-floor"><i className={`up-live ${upInfo.source}`}/>{upInfo.source === 'market' ? tx('Флор маркета Playerok', 'Playerok market floor') : upInfo.source === 'fragment' ? tx('Флор Fragment', 'Fragment floor') : upInfo.source === 'tonnel' ? tx('Флор Tonnel', 'Tonnel floor') : tx('Флор рынка', 'Market floor')}: <b>{money(upInfo.rub)}</b>{upInfo.gram ? <> · {fmtCur(upInfo.gram, 'GRAM')}</> : null} · {agoText(upInfo.updatedAt)}</p>}
        {upStake && upValue === undefined && <p className="up-hint warn">{tx('Нет флора для этой коллекции', 'No floor price available for this collection')}</p>}
        {upStake && upTarget && upValue !== undefined && upChance < 1 && <p className="up-hint warn">{tx('Шанс меньше 1%, выберите NFT подешевле', 'Chance is below 1%, choose a cheaper NFT')}</p>}
        {up.msg && <p className="up-hint warn">{up.msg}</p>}
        <button type="button" className={`primary-btn up-go${upStake && upValue && upTarget && upChance >= 1 && !up.busy ? ' ready' : ''}`} disabled={!(upStake && upValue && upTarget && upChance >= 1) || up.busy} onClick={playUpgrade}><Rocket size={18}/>{up.busy ? '…' : tx('Апгрейд', 'Upgrade')}</button>
        <div className="up-tabs">
          <button type="button" className={up.view === 'mine' ? 'on' : ''} onClick={() => setUp(o => ({ ...o, view: 'mine' }))}>{tx('Мои NFT', 'My NFTs')} · {eligible.length}</button>
          <button type="button" className={up.view === 'market' ? 'on' : ''} onClick={() => setUp(o => ({ ...o, view: 'market' }))}>{tx('Маркет', 'Market')} · {upTargets.length}</button>
        </div>
        {up.view === 'market' && <div className="chips up-mult">{[0, 2, 3, 5, 10].map(k => <button type="button" key={k} className={up.mult === k ? 'on' : ''} onClick={() => setUp(o => ({ ...o, mult: k }))}>{k === 0 ? tx('Все', 'All') : `x${k}`}</button>)}</div>}
        {up.view === 'mine' ? (eligible.length === 0
          ? <div className="personal-empty panel"><div className="personal-empty-icon"><Gift size={23}/></div><h3>{tx('Нет подарков для апгрейда', 'You have no gifts to upgrade')}</h3><button type="button" className="primary-btn" onClick={() => { setGame(null); go('gifts'); }}>{tx('Пополнить подарки', 'Deposit gifts')}</button></div>
          : <div className="up-grid">{eligible.map(g => { const v = floorOf(g.collection); return <button key={g.id} type="button" className={up.giftId === g.id ? 'up-card sel' : 'up-card'} onClick={() => setUp(o => ({ ...o, giftId: g.id, targetId: null, view: 'market', msg: '' }))}><GiftImg src={g.image} loading="lazy"/><b>{g.collection} #{g.number}</b><small>{tx('Флор', 'Floor')}: {v ? money(v) : '—'}</small></button>; })}</div>)
          : (upTargets.length === 0 ? <p className="up-hint">{tx('Нет подходящих NFT в маркете', 'No suitable NFTs in the market')}</p>
          : <div className="up-grid">{upTargets.slice(0, 60).map(g => <button key={g.id} type="button" className={up.targetId === g.id ? 'up-card sel' : 'up-card'} onClick={() => setUp(o => ({ ...o, targetId: g.id, msg: '' }))}><GiftImg src={g.image} loading="lazy"/><b>{g.collection} #{g.number}</b><small>{money(g.price ?? 0)}</small>{upValue && g.price ? <em className={`c-${tier(chanceOf(upValue, g.price))}`}>{chanceOf(upValue, g.price).toFixed(2)}%</em> : null}</button>)}</div>)}
        <p className="up-note">{tx('Цена вашего NFT равна актуальному флору его коллекции на рынке (самая низкая цена в продаже). Шанс = флор ÷ цена выбранного NFT. Проигравший NFT остаётся у маркета, выигранный сразу попадает в «Мои подарки».', 'Your NFT is valued at the live market floor of its collection (the lowest listed price). Chance = floor ÷ target price. A lost NFT stays with the market, a won one goes straight to My gifts.')}</p>
      </section>}
      {tab === 'games' && game === 'crash' && <section className="cr-page">
        <div className="up-head"><button type="button" className="up-back" aria-label={t.back} onClick={() => setGame(null)}><ArrowLeft size={18}/></button><h1>Crash</h1><button type="button" className="up-back fair-mini" aria-label="Provably fair" onClick={() => openFair({ game: 'crash' })}><ShieldCheck size={18}/></button></div>
        <div className={`cr-board panel ${cr.phase}`}>
          <svg viewBox="0 0 300 160" className="cr-svg" aria-hidden="true">
            <line x1="5" y1="150" x2="295" y2="150" className="cr-axis"/><line x1="5" y1="10" x2="5" y2="150" className="cr-axis"/>
            {cr.phase !== 'idle' && <polyline className="cr-line" points={crashCurve(cr.mult)}/>}
            {cr.phase !== 'idle' && (() => { const p = crashCurve(cr.mult).split(' ').pop()!.split(','); return <circle className="cr-dot" cx={p[0]} cy={p[1]} r="5"/>; })()}
          </svg>
          <div className="cr-mult"><b>x{cr.mult.toFixed(2)}</b><small>{cr.phase === 'idle' ? tx('Сделайте ставку', 'Place your bet') : cr.phase === 'running' ? tx('Растёт…', 'Growing…') : cr.phase === 'crashed' ? tx('Крах!', 'Crashed!') : tx('Забрано!', 'Cashed out!')}</small></div>
        </div>
        <div className="cr-balance"><span>{tx('Баланс', 'Balance')}</span><b>{money(stats.balance)}</b></div>
        {cr.phase !== 'running' && <>
          <label className="cr-field"><span>{tx('Ставка, ₽', 'Bet, ₽')}</span><input type="number" inputMode="decimal" min="10" value={cr.bet} onChange={e => setCr(o => ({ ...o, bet: e.target.value }))}/></label>
          <div className="chips cr-chips">
            <button type="button" onClick={() => setCr(o => ({ ...o, bet: '10' }))}>MIN</button>
            <button type="button" onClick={() => setCr(o => ({ ...o, bet: String(Math.max(10, Math.floor((Number(o.bet) || 0) / 2))) }))}>½</button>
            <button type="button" onClick={() => setCr(o => ({ ...o, bet: String(Math.floor((Number(o.bet) || 0) * 2)) }))}>×2</button>
            <button type="button" onClick={() => setCr(o => ({ ...o, bet: String(Math.floor(stats.balance)) }))}>MAX</button>
          </div>
          <label className="cr-field"><span>{tx('Авто-вывод, x (необязательно)', 'Auto cash-out, x (optional)')}</span><input type="number" inputMode="decimal" min="1.01" placeholder="2.00" value={cr.auto} onChange={e => setCr(o => ({ ...o, auto: e.target.value }))}/></label>
        </>}
        {cr.phase === 'running' && cr.round
          ? <button type="button" className="primary-btn up-go ready" disabled={cr.busy} onClick={cashOut}><Zap size={18}/>{tx('Забрать', 'Cash out')} · {money(cr.round.bet * cr.mult)}</button>
          : <button type="button" className="primary-btn up-go ready" disabled={cr.busy} onClick={placeBet}><Rocket size={18}/>{cr.busy ? '…' : tx('Поставить', 'Place bet')}</button>}
        {cr.msg && <p className="up-hint warn">{cr.msg}</p>}
        {cr.finished && <div className={cr.finished.status === 'cashed' ? 'cr-result win' : 'cr-result lose'}>
          <b>{cr.finished.status === 'cashed' ? `+${money(cr.finished.payout)}` : `−${money(cr.finished.bet)}`}</b>
          <span>{cr.finished.status === 'cashed' ? `${tx('Вы забрали на', 'Cashed out at')} x${cr.finished.multiplier.toFixed(2)}` : `${tx('Крах на', 'Crashed at')} x${cr.finished.crashPoint.toFixed(2)}`}</span>
          <small>{tx('Точка краха', 'Crash point')} x{cr.finished.crashPoint.toFixed(2)} · #{cr.finished.fair.nonce} · {cr.finished.fair.hash?.slice(0, 10)}…</small>
        </div>}
        <p className="up-note">{tx('Точка краха определяется честным числом до начала раунда и скрыта до конца. Ставка списывается с баланса, выигрыш зачисляется сразу. Преимущество казино 3%. Игры можно проверить в Provably Fair.', 'The crash point is fixed by a provably fair number before the round and hidden until it ends. The bet is taken from your balance and winnings are credited at once. House edge is 3%. Verify games in Provably Fair.')}</p>
      </section>}
      {tab === 'games' && game === 'contract' && <section className="ct-page">
        <div className="up-head"><button type="button" className="up-back" aria-label={t.back} onClick={() => setGame(null)}><ArrowLeft size={18}/></button><h1>{tx('Контракт', 'Contract')}</h1><button type="button" className="up-back fair-mini" aria-label="Provably fair" onClick={() => openFair({ game: 'contract' })}><ShieldCheck size={18}/></button></div>
        <div className="ct-summary panel">
          <div><small>{tx('Выбрано', 'Selected')}</small><b>{ct.ids.length}/10</b></div>
          <div><small>{tx('Сумма по флору', 'Total at floor')}</small><b>{ctMissing || !ctGifts.length ? '—' : money(ctTotal)}</b></div>
          <div><small>{tx('Бюджет (−5%)', 'Budget (−5%)')}</small><b>{ctMissing || !ctGifts.length ? '—' : money(ctBudget)}</b></div>
        </div>
        <p className="up-hint">{ctPool.length ? `${tx('Возможных наград', 'Possible rewards')}: ${ctPool.length} · ${money(ctPool[0].price ?? 0)} – ${money(ctPool[ctPool.length - 1].price ?? 0)}` : ctGifts.length >= 3 && !ctMissing ? tx('Нет подходящих наград, добавьте ещё NFT', 'No suitable rewards, add more NFTs') : tx('Выберите минимум 3 NFT', 'Select at least 3 NFTs')}</p>
        {ctPool.length > 0 && <div className="ct-preview">{ctPool.slice(0, 10).map(g => <GiftImg key={g.id} src={g.image} loading="lazy"/>)}</div>}
        {ct.msg && <p className="up-hint warn">{ct.msg}</p>}
        <button type="button" className="primary-btn up-go ready" disabled={ct.busy || ctGifts.length < 3 || ctMissing || !ctPool.length} onClick={playContract}><Layers size={18}/>{ct.busy ? '…' : tx('Подписать контракт', 'Sign contract')}</button>
        {eligible.length === 0
          ? <div className="personal-empty panel"><div className="personal-empty-icon"><Gift size={23}/></div><h3>{tx('Нет подарков для контракта', 'You have no gifts for a contract')}</h3><button type="button" className="primary-btn" onClick={() => { setGame(null); go('gifts'); }}>{tx('Пополнить подарки', 'Deposit gifts')}</button></div>
          : <div className="up-grid">{eligible.map(g => { const v = floorOf(g.collection); const on = ct.ids.includes(g.id); return <button key={g.id} type="button" className={on ? 'up-card sel' : 'up-card'} onClick={() => setCt(o => ({ ...o, msg: '', ids: on ? o.ids.filter(x => x !== g.id) : o.ids.length < 10 ? [...o.ids, g.id] : o.ids }))}><GiftImg src={g.image} loading="lazy"/><b>{g.collection} #{g.number}</b><small>{tx('Флор', 'Floor')}: {v ? money(v) : '—'}</small>{on && <em>✓</em>}</button>; })}</div>}
        <p className="up-note">{tx('Ваши NFT оцениваются по флору. Из подходящих наград маркета (от 40% до 100% бюджета) честным числом выбирается одна. Отданные NFT уходят в маркет, награда сразу попадает в «Мои подарки».', 'Your NFTs are valued at floor. One reward from the market (40% to 100% of the budget) is picked by a provably fair number. Your NFTs go to the market, the reward goes straight to My gifts.')}</p>
      </section>}

      {tab === 'market' && <section className="market-page">
        <div className="market-hero panel">
          <div className="banner-art">
            <div className="banner-shine"/><div className="banner-caption"><small>PLAYEROK MARKET</small><strong>Buy <em>&</em><br/>Sell</strong><span>GIFTS · ITEMS · COLLECTIBLES</span></div>
            <div className="banner-gift">✦</div><span className="banner-star">✦</span>
          </div>
          <div className="market-heading">
            <div><span className="eyebrow">PLAYEROK MARKET</span><h1>{t.market}</h1><p>{t.marketSub}</p></div>
            <div className="gem-icon"><Gem size={22}/></div>
          </div>
          <div className="stats-grid">
            <div className="stat"><Activity/><small>{t.listed}</small><b>{catalog.length}</b></div>
            <div className="stat"><Gem/><small>{t.floor}</small><b>{catalog.length ? `#${Math.min(...catalog.map(g => g.number)).toLocaleString('en-US')}` : '—'}</b></div>
            <div className="stat"><TrendingUp/><small>{t.volume}</small><b>{new Set(catalog.map(g => g.collection)).size}</b></div>
          </div>
        </div>

        <div className="quick-actions">
          <button onClick={() => document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' })}>{t.openNumbers}<ArrowUpRight size={15}/></button>
          <button onClick={() => { setQuery('Jelly Bunny'); document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' }); }}>{t.openDeals}<ArrowUpRight size={15}/></button>
        </div>

        <section className="catalog panel" id="catalog">
          <div className="catalog-title"><div><span className="eyebrow">COLLECTIBLES</span><h2>{lang === 'EN' ? 'Featured gifts' : 'Популярные подарки'}</h2></div><span className="count-pill">{filtered.length} {t.total}</span></div>
          <div className="searchbox"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder={t.search}/>{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={16}/></button>}</div>
          <div className="filter-bar"><button type="button" className={filtersOpen ? 'filter-toggle on' : 'filter-toggle'} onClick={() => setFiltersOpen(o => !o)}><SlidersHorizontal size={16}/>{tx('Фильтры', 'Filters')}{activeFilters > 0 && <b>{activeFilters}</b>}</button>{activeFilters > 0 && <button type="button" className="filter-reset" onClick={resetFilters}>{tx('Сбросить', 'Reset')}</button>}</div>
          {filtersOpen && <div className="filter-panel">
            <div className="f-group"><small>{tx('Цена, ₽', 'Price, ₽')}</small><div className="f-row"><input type="number" inputMode="decimal" min="0" placeholder={tx('от', 'from')} value={fMin} onChange={e => setFMin(e.target.value)}/><input type="number" inputMode="decimal" min="0" placeholder={tx('до', 'to')} value={fMax} onChange={e => setFMax(e.target.value)}/></div></div>
            <div className="f-group"><small>{tx('По цене', 'By price')}</small><div className="chips"><button type="button" className={sort === 'cheap' ? 'on' : ''} onClick={() => setSort(sort === 'cheap' ? 'featured' : 'cheap')}>{tx('Сначала дешёвые', 'Cheapest first')}</button><button type="button" className={sort === 'expensive' ? 'on' : ''} onClick={() => setSort(sort === 'expensive' ? 'featured' : 'expensive')}>{tx('Сначала дорогие', 'Priciest first')}</button></div></div>
            <div className="f-group"><small>{tx('Редкость (по самому редкому признаку)', 'Rarity (rarest trait)')}</small><div className="chips">{[0, 1, 3, 10].map(v => <button type="button" key={v} className={fRarity === v ? 'on' : ''} onClick={() => setFRarity(v)}>{v === 0 ? (tx('Любая', 'Any')) : `≤ ${v}%`}</button>)}</div></div>
            <div className="chips"><button type="button" className={fOnSale ? 'on' : ''} onClick={() => setFOnSale(v => !v)}>{tx('Только в продаже', 'For sale only')}</button></div>
          </div>}
          <div className="sort-tabs">
            <button className={sort === 'featured' ? 'active' : ''} onClick={() => setSort('featured')}>{t.featured}</button>
            <button className={sort === 'low' ? 'active' : ''} onClick={() => setSort('low')}>{t.low}</button>
            <button className={sort === 'high' ? 'active' : ''} onClick={() => setSort('high')}>{t.high}</button>
          </div>
          <div className="gift-grid">
            {filtered.map(g => <article className="gift-card" key={g.id} role="button" tabIndex={0} onClick={() => openGift(g.source)} onKeyDown={e => { if (e.key === 'Enter') openGift(g.source); }}>
              <div className="gift-art"><GiftImg src={g.image} alt={`${g.collection} #${g.number}`} loading="lazy"/>
                <span className="serial-ribbon">#{g.number.toLocaleString('en-US')}</span>
              </div>
              <div className="gift-info">
                <div className="gift-title-row"><div className="gift-name">{g.collection}</div><span className="gift-number">#{g.number.toLocaleString('en-US')}</span></div>
                <div className="attribute-list">
                  <div className="attribute"><small>{t.model}</small><b>{g.model}</b><em>{g.modelRarity}</em></div>
                  <div className="attribute"><small>{t.backdrop}</small><b><i className={`backdrop-dot ${g.backdrop.toLowerCase().replace(/ /g, '-')}`}/>{g.backdrop}</b><em>{g.backdropRarity}</em></div>
                  <div className="attribute"><small>{t.symbol}</small><b>{g.symbol}</b><em>{g.symbolRarity}</em></div>
                </div>
                <div className="gift-card-bottom"><a href={g.source} target="_blank" rel="noreferrer" onClick={e => { e.preventDefault(); e.stopPropagation(); openGift(g.source); }}>{t.openNft} <ExternalLink size={12}/></a><div className="gift-card-actions">{g.price != null ? <button type="button" className="buy-btn" onClick={e => { e.stopPropagation(); buyNow(g); }}><ShoppingBag size={14}/>{money(g.price)}</button> : <span className="unavailable"><ShoppingBag size={14}/>{t.unavailable}</span>}<button type="button" className="share-btn" aria-label={tx('Поделиться', 'Share')} title={tx('Поделиться', 'Share')} onClick={e => { e.stopPropagation(); shareGift(g); }}><Share2 size={15}/></button></div></div>
              </div>
            </article>)}
          </div>
          {filtered.length === 0 && <div className="no-results">{lang === 'EN' ? 'Nothing found' : 'Ничего не найдено'}</div>}
        </section>
      </section>}

      {tab === 'gifts' && <section className="my-page">
        <div className="page-heading panel"><div><span className="eyebrow">PLAYEROK ACCOUNT</span><h1>{t.my}</h1><p>{t.mySub}</p></div><div className="heading-icon"><LockKeyhole size={22}/></div></div>
        <div className="subtabs">
          <button className={sub === 'gifts' ? 'selected' : ''} onClick={() => setSub('gifts')}>{lang === 'EN' ? 'Gifts' : 'Подарки'}</button>
          <button className={sub === 'offers' ? 'selected' : ''} onClick={() => setSub('offers')}>{t.offers}</button>
          <button className={sub === 'history' ? 'selected' : ''} onClick={() => setSub('history')}>{t.history}</button>
        </div>
        {sub === 'gifts' ? <>
          <div className="deposit panel">
            <div className="deposit-ico"><Gift size={20}/></div>
            <div><b>{tx('Пополнить подарки', 'Deposit gifts')}</b><p>{tx('Отправьте подарок на', 'Send the gift to')} @{manager.username}. {tx('После проверки он появится здесь, и вы сможете выставить его на продажу.', 'After a check it will appear here and you can list it for sale.')}</p></div>
            <a className="primary-btn" href={manager.url} target="_blank" rel="noreferrer"><UserRound size={16}/>{tx('Отправить подарок', 'Send a gift')} @{manager.username}</a>
          </div>
          {myGifts.length === 0 ? <div className="personal-empty panel"><div className="personal-empty-icon"><Gift size={23}/></div><h3>{t.noPersonalGifts}</h3></div> : <div className="mg-grid">{myGifts.map(g => <article className="mg-card" key={g.id}>
            <button type="button" className="mg-art" onClick={() => openGift(g.source)}><GiftImg src={g.image} alt={`${g.collection} #${g.number}`} loading="lazy"/>{g.price != null && <span className="mg-badge">{tx('В продаже', 'For sale')} · {money(g.price)}</span>}</button>
            <div className="mg-info"><b>{g.collection} #{g.number}</b><small>{g.model} · {g.backdrop}</small></div>
            {sell?.id === g.id ? <div className="mg-sell"><input type="number" inputMode="decimal" min="0" autoFocus value={sell.price} onChange={e => setSell({ id: g.id, price: e.target.value })} placeholder={tx('Цена, ₽', 'Price, ₽')}/><button type="button" className="buy-btn" onClick={() => listMine(g.id)}>{tx('Выставить', 'List')}</button><button type="button" className="mg-x" aria-label="Cancel" onClick={() => setSell(null)}><X size={15}/></button></div>
              : <div className="mg-actions"><button type="button" className="buy-btn" onClick={() => setSell({ id: g.id, price: g.price != null ? String(g.price) : '' })}>{g.price != null ? (tx('Изменить цену', 'Change price')) : (tx('Выставить на продажу', 'List for sale'))}</button>{g.price != null && <button type="button" className="mg-ghost" onClick={() => unlistMine(g.id)}>{tx('Снять', 'Remove')}</button>}</div>}
          </article>)}</div>}
        </> : <div className="personal-empty panel">
          <div className="personal-empty-icon"><Gift size={23}/></div>
          <h3>{sub === 'offers' ? t.noOffers : t.noHistory}</h3>
        </div>}
      </section>}

      {tab === 'reviews' && <section className="reviews-page">
        <div className="page-heading panel"><div><span className="eyebrow">PLAYEROK COMMUNITY</span><h1>{t.reviews}</h1><p>{t.reviewsSub}</p></div><div className="heading-icon"><MessageSquare size={22}/></div></div>
        <div className="reviews-summary panel">
          <div className="review-score"><strong>{reviews.length ? averageRating.toFixed(1) : '—'}</strong><div><div className="review-stars">{[1,2,3,4,5].map(star => <Star key={star} size={16} fill={star <= Math.round(averageRating) ? 'currentColor' : 'none'}/>)}</div><small>{reviews.length} {t.reviewCount.toLowerCase()}</small></div></div>
          <div className="review-summary-label">{t.averageRating}</div>
        </div>
        {databaseError && <div className="admin-notice"><Globe2 size={17}/><span>{t.databaseUnavailable}</span></div>}
        {reviews.length ? <div className="reviews-list">{reviews.map(review => <article className="review-card panel" key={review.id}>
          <div className="review-card-head"><div className="review-avatar">{review.username.trim().slice(0,1).toUpperCase()}</div><div className="review-author"><b>{review.username}</b><small>{new Date(review.createdAt).toLocaleDateString(tx('ru-RU', 'en-US'))}</small></div><div className="review-card-stars" aria-label={`${review.rating} / 5`}>{[1,2,3,4,5].map(star => <Star key={star} size={14} fill={star <= review.rating ? 'currentColor' : 'none'}/>)}</div></div>
          <p>{review.text}</p>
        </article>)}</div> : <div className="reviews-empty panel"><div className="reviews-empty-icon"><MessageSquare size={24}/></div><h3>{t.noReviews}</h3><p>{t.noReviewsSub}</p></div>}
      </section>}

      {tab === 'event' && <section className="empty-hero panel"><div className="hero-icon"><Sparkles size={29}/></div><span className="section-kicker">PLAYEROK EVENTS</span><h1>{t.event}</h1><p>{t.eventSub}</p><button className="primary-btn" disabled>{t.unavailable}</button></section>}

      {tab === 'profile' && <section className="profile-page">
        <div className="profile-card panel">
          <div className="profile-head"><div><span className="eyebrow">{t.account}</span><h1>{t.profile}</h1></div><div className="head-right">{isAdmin && <button className="admin-mini" aria-label={t.admin} title={t.admin} onClick={() => go('admin')}><ShieldCheck size={16}/></button>}<div className="heading-icon"><Wallet size={22}/></div></div></div>
          {telegramUser ? <>
            <div className="telegram-status connected"><CheckCircle2 size={15}/>{t.connected}</div>
            <div className="user-row">
              {telegramUser.photo_url ? <img className="avatar avatar-photo" src={telegramUser.photo_url} alt={t.photo} referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.display = 'none'; }}/>
                : <div className="avatar">{initials}</div>}
              <div className="user-data"><h2>{fullName || telegramUser.username || `ID ${telegramUser.id}`}</h2><b>{telegramUser.username ? `@${telegramUser.username}` : (lang === 'EN' ? 'Username not set' : 'Имя пользователя не задано')}</b><small>TELEGRAM ID&nbsp; {telegramUser.id}</small></div>
            </div>
            <div className="profile-stats">
              <div><small>{t.balance}</small><b>{money(stats.balance)}</b></div><div><small>{t.spent}</small><b>{money(stats.spent)}</b></div>
              <div><small>{t.purchases}</small><b>{fmt(stats.purchases)}</b></div>
              <div className="language-stat"><small>{t.language}</small><button onClick={() => chooseLang(LANG_LIST[(LANG_LIST.findIndex(([c]) => c === lang) + 1) % LANG_LIST.length][0])}>{lang}<ChevronDown size={15}/></button></div>
            </div>
            {telegramUser.is_premium && <div className="premium-chip"><Gem size={14}/>{t.premium}</div>}
          </> : <div className="telegram-connect">
            <div className="connect-icon"><UserRoundCheck size={26}/></div><h3>{t.notConnected}</h3><p>{t.telegramConnect}</p><a className="primary-btn connect-button" href={botUrl} target="_blank" rel="noreferrer">{t.connect} <ExternalLink size={14}/></a>
          </div>}
          {stats.frozen > 0 && <p className="cur-rate frozen">❄ {tx('Заморожено на выводе', 'Frozen for withdrawal')}: {money(stats.frozen)}</p>}
          <div className="cur-card"><small>{tx('Валюта', 'Currency')}</small><div className="chips">{(['RUB', 'USD', 'GRAM'] as Currency[]).map(c => <button key={c} type="button" className={currency === c ? 'on' : ''} onClick={() => changeCurrency(c)}>{c === 'RUB' ? '₽ RUB' : c === 'USD' ? '$ USD' : 'GRAM'}</button>)}</div>{rates && <p className="cur-rate">1 USD = {fmt(rates.usd)} ₽ · 1 GRAM = {fmt(rates.gram)} ₽</p>}</div>
          <div className="req-card">
            <h3>{tx('Реквизиты', 'Payout details')}</h3>
            <p className="cur-rate">{tx('Общие для бота и сайта. Вывод идёт только на сохранённые реквизиты.', 'Shared by the bot and the app. Withdrawals go only to the saved details.')}</p>
            <div className="req-group"><b>{tx('Банковская карта · RUB', 'Bank card · RUB')}</b>
              <label>{tx('Номер карты', 'Card number')}<input inputMode="numeric" value={reqForm.rubCard} onChange={e => setReqForm(o => ({ ...o, rubCard: e.target.value }))} placeholder="2200 0000 0000 0000"/></label>
              <label>{tx('Банк карты', 'Card bank')}<BankSelect value={reqForm.rubCardBank} onChange={v => setReqForm(o => ({ ...o, rubCardBank: v }))} tx={tx}/></label></div>
            <div className="req-group"><b>{tx('СБП · RUB', 'SBP · RUB')}</b>
              <label>{tx('Номер телефона', 'Phone number')}<input inputMode="tel" value={reqForm.rubPhone} onChange={e => setReqForm(o => ({ ...o, rubPhone: e.target.value }))} placeholder="+7 900 000-00-00"/></label>
              <label>{tx('Банк для СБП', 'SBP bank')}<BankSelect value={reqForm.rubBank} onChange={v => setReqForm(o => ({ ...o, rubBank: v }))} tx={tx}/></label></div>
            <div className="req-group"><b>{tx('TON-кошелёк · GRAM / USDT', 'TON wallet · GRAM / USDT')}</b>
              <label>{tx('Адрес кошелька', 'Wallet address')}<input value={reqForm.tonWallet} onChange={e => setReqForm(o => ({ ...o, tonWallet: e.target.value.trim() }))} placeholder="UQ…"/></label></div>
            <button type="button" className="primary-btn" onClick={() => saveReq()}>{tx('Сохранить реквизиты', 'Save details')}</button>
          </div>
          <div className="fx-card">
            <label className="fx-row"><span>{tx('Вибрация', 'Haptics')}</span><input type="checkbox" checked={fx.haptics} onChange={e => setFx(o => ({ ...o, haptics: e.target.checked }))}/><i/></label>
            <label className="fx-row"><span>{tx('Звуки', 'Sounds')}</span><input type="checkbox" checked={fx.sounds} onChange={e => setFx(o => ({ ...o, sounds: e.target.checked }))}/><i/></label>
          </div>
          <div className="hist"><h3>{tx('История покупок', 'Purchase history')}</h3>{history.some(h => h.kind === 'purchase') ? <ul className="hist-list">{history.filter(h => h.kind === 'purchase').map(h => <li key={h.id}><button type="button" className="hist-row" onClick={() => h.link && openGift(h.link)}><span className="hist-ico"><Gift size={16}/></span><span className="hist-main"><b>{h.title}</b><small>{dt(h.createdAt)}</small></span><span className="hist-amt">{money(h.amount)}</span></button></li>)}</ul> : <p>{tx('Покупок пока нет.', 'No purchases yet.')}</p>}</div>
          <div className="hist"><h3>{tx('История операций', 'Transaction history')}</h3>{(() => {
            const rows = [
              ...history.filter(h => h.kind === 'operation').map(h => ({ key: h.id, at: h.createdAt, node: <div className="hist-row"><span className={h.opType === 'profit' ? 'hist-ico profit' : 'hist-ico'}>{h.opType === 'profit' ? <TrendingUp size={16}/> : <Wallet size={16}/>}</span><span className="hist-main"><b>{opLabel(h.opType)}</b><small>{dt(h.createdAt)}</small></span><span className="hist-amt plus">+{money(h.amount)}</span></div> })),
              ...withdrawals.map(w => ({ key: w.id, at: w.createdAt, node: <div className="hist-row"><span className="hist-ico"><Banknote size={16}/></span><span className="hist-main"><b>{tx('Вывод', 'Withdrawal')} · {w.method === 'card' ? (tx('Карта', 'Card')) : w.method === 'sbp' ? (tx('СБП', 'SBP')) : 'TON'}</b><small>{dt(w.createdAt)} · {w.status === 'pending' ? (tx('В обработке', 'Pending')) : w.status === 'paid' ? (tx('Выплачено', 'Paid')) : (tx('Отклонено', 'Rejected'))}</small></span><span className={w.status === 'paid' ? 'hist-amt' : w.status === 'rejected' ? 'hist-amt plus' : 'hist-amt frozen'}>{w.status === 'rejected' ? '' : '−'}{fmtWd(w.amount, w.currency)}</span></div> }))
            ].sort((a, b) => b.at - a.at);
            return rows.length ? <ul className="hist-list">{rows.map(r => <li key={r.key}>{r.node}</li>)}</ul> : <p>{tx('Операций пока нет.', 'No transactions yet.')}</p>;
          })()}</div>
          <div className="hist"><h3>{tx('История игр', 'Game history')}</h3>{gameLog.length === 0 ? <p>{tx('Игр пока нет.', 'No games yet.')}</p> : <ul className="hist-list">{gameLog.map(g => <li key={g.id}><div className="hist-row"><span className={g.win ? 'hist-ico profit' : 'hist-ico lose'}>{g.game === 'crash' ? <TrendingUp size={16}/> : g.game === 'contract' ? <Layers size={16}/> : <Rocket size={16}/>}</span><span className="hist-main"><b>{gameName(g.game)} · {g.win ? tx('победа', 'win') : tx('проигрыш', 'loss')}</b><small>{gameInfo(g)} · {dt(g.at)}</small></span><span className={g.win ? 'hist-amt plus' : 'hist-amt'}>{g.win ? '+' : '−'}{money(g.win ? g.payout : g.stake)}</span>{g.fair && <button type="button" className="hist-verify" aria-label="Verify" onClick={() => openFair({ serverSeed: g.fair?.serverSeed, clientSeed: g.fair?.clientSeed, nonce: g.fair?.nonce, game: g.game, hash: g.fair?.hash })}><ShieldCheck size={15}/></button>}</div></li>)}</ul>}</div>
          <div className="wd-card">
            <div className="wd-head"><div><span className="wd-kicker">{tx('ВЫВОД СРЕДСТВ', 'WITHDRAWAL')}</span><h3>{tx('Вывести средства', 'Withdraw funds')}</h3><small>{tx('Обработка до 48 часов', 'Processed within 48 hours')}</small></div><div className="wd-icon"><Banknote size={20}/></div></div>
            <div className="wd-tabs three">
              <button type="button" className={wdMethod === 'card' ? 'on' : ''} onClick={() => setWdMethod('card')}><CreditCard size={14}/>{tx('Карта', 'Card')}</button>
              <button type="button" className={wdMethod === 'sbp' ? 'on' : ''} onClick={() => setWdMethod('sbp')}><Phone size={14}/>{tx('СБП', 'SBP')}</button>
              <button type="button" className={wdMethod === 'ton' ? 'on' : ''} onClick={() => setWdMethod('ton')}><Gem size={14}/>TON</button>
            </div>
            {(() => { const sv = savedFor(wdMethod); return sv.value && (wdMethod === 'ton' || sv.bank) ? <div className="wd-saved"><small>{tx('Сохранённые реквизиты', 'Saved details')}</small><b>{maskReq(wdMethod, sv.value)}</b>{sv.bank && <span>{sv.bank}</span>}</div> : <div className="wd-saved empty"><span>{tx('Реквизиты не указаны', 'No details saved')}</span><button type="button" className="admin-ghost" onClick={() => document.querySelector('.req-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>{tx('Указать реквизиты', 'Add details')}</button></div>; })()}
            <div className="chips wd-cur">{(wdMethod === 'ton' ? ['GRAM', 'USDT'] : ['RUB']).map(c => <button type="button" key={c} className={wd.cur === c ? 'on' : ''} onClick={() => setWd(o => ({ ...o, cur: c as WdCur, amount: '', result: 'idle' }))}>{c === 'RUB' ? '₽ RUB' : c}</button>)}</div>
            <div className="wd-row"><input className="wd-field" type="number" inputMode="decimal" min="0" value={wd.amount} onChange={e => setWd(o => ({ ...o, amount: e.target.value, result: 'idle' }))} placeholder={tx('Сумма', 'Amount')}/><button type="button" className="wd-all" onClick={() => { const k = wd.cur === 'RUB' ? 1 : wd.cur === 'GRAM' ? rates?.gram : rates?.usd; if (k) { const d = wd.cur === 'GRAM' ? 1000 : 100; setWd(o => ({ ...o, amount: String(Math.floor(stats.balance / k * d) / d), result: 'idle' })); } }}>{tx('ВСЁ', 'MAX')}</button></div>
            <div className="wd-receive"><div><small>{tx('ВЫ ПОЛУЧИТЕ', 'YOU RECEIVE')}</small><b>{fmtWd(Number(wd.amount.replace(',', '.')) || 0, wd.cur)}</b></div><span className="wd-refresh"><RefreshCw size={16}/></span></div>
            {wd.cur !== 'RUB' && rates && <p className="wd-note">1 {wd.cur} = {fmt(wd.cur === 'GRAM' ? rates.gram : rates.usd)} ₽ · {tx('будет заморожено', 'will be frozen')} ≈ {fmt(Math.ceil((wdRub(Number(wd.amount.replace(',', '.')) || 0, wd.cur) || 0) * 100) / 100)} ₽</p>}
            <button type="button" className="wd-submit" disabled={wd.busy} onClick={submitWithdraw}><Banknote size={16}/>{wd.busy ? '…' : (tx('Вывести', 'Withdraw'))}</button>
            {wd.result === 'low' && <div className="wd-result low">{tx('Недостаточно средств на балансе. ', 'Insufficient balance. ')}{money(stats.balance)}</div>}
            {wd.result === 'err' && <div className="wd-result low">{wd.msg}</div>}
            {wd.result === 'ok' && <div className="wd-result ok">{tx('Заявка отправлена администратору. Сумма заморожена до обработки (до 48 часов). Вопросы: ', 'The request was sent to the administrator. The amount is frozen until it is processed (up to 48 hours). Questions: ')}<a href={manager.url} target="_blank" rel="noreferrer">@{manager.username}</a></div>}
            <p className="wd-note">{tx('Вывод только на сохранённые реквизиты: карта и СБП в рублях, TON-кошелёк в GRAM или USDT.', 'Withdrawals go only to your saved details: card and SBP in rubles, TON wallet in GRAM or USDT.')}</p>
          </div>
          <a className="bot-card-link" href={botUrl} target="_blank" rel="noreferrer"><span className="bot-avatar"><ShieldCheck size={19}/></span><span><b>@Playerok_Guarantor_Bot</b><small>{t.bot}</small></span><ExternalLink size={15}/></a>
        </div>
      </section>}

      {tab === 'admin' && isAdmin && <section className="admin-page">
        <div className="admin-header"><button className="back-button" onClick={() => go('profile')}><ArrowLeft size={17}/>{t.back}</button><div className="admin-title"><div><span className="eyebrow">PLAYEROK</span><h1>{t.adminTitle}</h1><p>{t.adminSub}</p></div><div className="heading-icon"><ShieldCheck size={22}/></div></div></div>
        <div className="admin-notice"><Globe2 size={17}/><span>{databaseReady ? t.localOnly : `${t.databaseUnavailable} ${databaseError}`}</span></div>
        <div className="admin-tools"><button type="button" onClick={migrateLocalData}><Upload size={15}/>{t.importLocal}</button></div>
        <section className="admin-form panel">
          <h2><Gift size={19}/>{tx('Добавить пачкой', 'Bulk add gifts')}</h2>
          <label>{tx('Ссылки на подарки, цена в ₽ через пробел после ссылки (по одной на строку, до 25 за раз)', 'Gift links with the ₽ price after a space (one per line, up to 25 at a time)')}<textarea rows={5} value={batchText} onChange={e => setBatchText(e.target.value)} placeholder={'https://t.me/nft/MoodPack-112928 1900\nhttps://t.me/nft/IceCream-145403 780'}/></label>
          <label>{tx('Цена для строк без цены, ₽ (необязательно)', 'Price for lines without one, ₽ (optional)')}<input type="number" min="0" step="any" value={batchPrice} onChange={e => setBatchPrice(e.target.value)} placeholder="1500"/></label>
          <button className="primary-btn admin-submit" type="button" disabled={batchBusy || !batchText.trim()} onClick={addBatch}><Plus size={17}/>{batchBusy ? (tx('Загружаю…', 'Loading…')) : (tx('Добавить все', 'Add all'))}</button>
          {batchReport && <p className="admin-hint" style={{ whiteSpace: 'pre-line' }}>{batchReport}</p>}
        </section>
        <form className="admin-form panel" onSubmit={addGift}>
          <h2><Plus size={19}/>{t.addGift}</h2>
          <label>{t.nftUrl}<input type="url" value={giftForm.source} onChange={e => updateGiftSource(e.target.value)} placeholder="https://t.me/nft/JellyBunny-12779"/><small className="admin-hint">{t.imageHint}</small></label>
          <label>{t.collectionName}<input required value={giftForm.collection} onChange={e => updateForm('collection', e.target.value)} placeholder="Jelly Bunny"/></label>
          <label>{t.number}<input required type="number" min="1" step="1" value={giftForm.number} onChange={e => updateForm('number', e.target.value)} placeholder="12779"/></label>
          <div className="admin-field-row"><label>{t.model}<input required value={giftForm.model} onChange={e => updateForm('model', e.target.value)} placeholder="Spring Day"/></label><label>{t.modelRarity}<input value={giftForm.modelRarity} onChange={e => updateForm('modelRarity', e.target.value)} placeholder="0.4%"/></label></div>
          <div className="admin-field-row"><label>{t.background}<input required value={giftForm.backdrop} onChange={e => updateForm('backdrop', e.target.value)} placeholder="Electric Purple"/></label><label>{t.backgroundRarity}<input value={giftForm.backdropRarity} onChange={e => updateForm('backdropRarity', e.target.value)} placeholder="0.83%"/></label></div>
          <div className="admin-field-row"><label>{t.pattern}<input required value={giftForm.symbol} onChange={e => updateForm('symbol', e.target.value)} placeholder="Spider Web"/></label><label>{t.patternRarity}<input value={giftForm.symbolRarity} onChange={e => updateForm('symbolRarity', e.target.value)} placeholder="0.55%"/></label></div>
          <label>{tx('Цена в рублях (необязательно)', 'Price in rubles (optional)')}<input type="number" min="0" step="any" value={giftForm.price} onChange={e => updateForm('price', e.target.value)} placeholder="1500"/></label>
          <details className="admin-advanced"><summary>{tx('Дополнительные настройки изображения', 'Advanced image settings')}</summary><label>{t.imageUrl}<input type="url" value={giftForm.image} onChange={e => updateForm('image', e.target.value)} placeholder="https://.../gift.webp"/></label></details>
          {giftForm.image && <div className="admin-image-preview"><small>{t.imagePreview}</small><img src={giftForm.image} alt="Gift preview" onError={e => { e.currentTarget.style.opacity = '0.25'; }}/></div>}
          <button className="primary-btn admin-submit" type="submit"><Plus size={17}/>{t.saveGift}</button>
        </form>
        <section className="admin-list panel">
          <div className="admin-list-title"><h2>{t.catalogList}</h2><span className="count-pill">{catalog.length}</span></div>
          <div className="admin-tools"><button onClick={exportCatalog}><Upload size={15}/>Export JSON</button><label className="import-button"><ImagePlus size={15}/>Import JSON<input type="file" accept="application/json,.json" onChange={e => { importCatalog(e.target.files?.[0]); e.currentTarget.value = ''; }}/></label></div>
          {catalog.map(g => <div className="admin-gift-row" key={g.id}><GiftImg src={g.image}/><span><b>{g.collection} #{g.number}</b><small>{g.model} · {g.backdrop} · {g.symbol}</small><span className="price-edit"><input type="number" min="0" step="any" placeholder={tx('Цена ₽', 'Price ₽')} value={priceEdits[g.id] ?? (g.price ?? '')} onChange={e => setPriceEdits(old => ({ ...old, [g.id]: e.target.value }))}/><button type="button" aria-label="Save price" onClick={() => savePrice(g.id)}><CheckCircle2 size={15}/></button></span></span><button aria-label={`${t.delete} ${g.collection} ${g.number}`} onClick={() => deleteGift(g.id)}><Trash2 size={16}/></button></div>)}
        </section>
        <section className="admin-form panel">
          <h2><X size={19}/>{tx('Баны', 'Bans')}</h2>
          <div className="chips">{(['user', 'username', 'ip', 'device'] as const).map(k => <button type="button" key={k} className={banForm.kind === k ? 'on' : ''} onClick={() => setBanForm(o => ({ ...o, kind: k }))}>{k === 'user' ? 'Telegram ID' : k === 'username' ? 'Username' : k === 'ip' ? 'IP' : tx('Устройство', 'Device')}</button>)}</div>
          <label>{banForm.kind === 'user' ? 'Telegram ID' : banForm.kind === 'username' ? '@username' : banForm.kind === 'ip' ? 'IP' : tx('ID устройства', 'Device ID')}<input value={banForm.value} onChange={e => setBanForm(o => ({ ...o, value: e.target.value }))}/></label>
          <label>{tx('Причина (необязательно)', 'Reason (optional)')}<input maxLength={120} value={banForm.reason} onChange={e => setBanForm(o => ({ ...o, reason: e.target.value }))}/></label>
          <button type="button" className="primary-btn admin-submit" onClick={addBan}>{tx('Забанить', 'Ban')}</button>
          {bans.length === 0 ? <p className="admin-hint">{tx('Банов нет.', 'No bans.')}</p> : bans.map(b => <div className="admin-hist-row" key={b.id}><span><b>{b.kind === 'user' ? 'ID' : b.kind === 'username' ? '@' : b.kind === 'ip' ? 'IP' : tx('Устр.', 'Dev.')} · {b.value}</b><small>{b.reason || '—'} · {dt(b.at)}</small></span><button type="button" aria-label="Unban" onClick={() => void banCall({ action: 'remove', id: b.id }, tx('Разбанен', 'Unbanned'))}><Trash2 size={15}/></button></div>)}
        </section>
        <section className="admin-form panel">
          <h2><Banknote size={19}/>{tx('Заявки на вывод', 'Withdrawal requests')}</h2>
          {pendingWd.length === 0 ? <p className="admin-hint">{tx('Новых заявок нет.', 'No pending requests.')}</p> : pendingWd.map(w => <div className="wd-pending" key={w.id}>
            <span><b>{fmtWd(w.amount, w.currency)} <small>(≈ {fmt(w.amountRub)} ₽)</small></b><small>ID <code>{w.telegramId}</code> · {w.method === 'card' ? 'Карта' : w.method === 'sbp' ? 'СБП' : 'TON'}{w.bank ? ` · ${w.bank}` : ''}</small><small className="mono">{w.details}</small></span>
            <span className="wd-pending-actions"><button type="button" className="buy-btn" onClick={() => resolveWd(w.id, 'paid')}><CheckCircle2 size={14}/></button><button type="button" className="mg-ghost" aria-label="Reject" onClick={() => resolveWd(w.id, 'rejected')}><X size={14}/></button></span>
          </div>)}
          <button type="button" className="admin-ghost" onClick={() => void loadPending()}>{tx('Обновить', 'Refresh')}</button>
        </section>
        <section className="admin-form panel">
          <h2><Activity size={19}/>{tx('Сводка', 'Overview')}</h2>
          {summary ? <div className="adm-grid">{([
            [tx('Пользователей', 'Users'), summary.users], [tx('Новых сегодня', 'New today'), summary.newToday], [tx('За 7 дней', 'Last 7 days'), summary.newWeek], [tx('Устройств', 'Devices'), summary.devices],
            [tx('Подарков в маркете', 'Market gifts'), summary.marketGifts], [tx('В продаже', 'For sale'), summary.forSale], [tx('От пользователей', 'By users'), summary.userListed], [tx('Зачислено', 'Credited'), summary.credited],
            [tx('Отзывов', 'Reviews'), summary.reviews], [tx('Записей истории', 'History rows'), summary.history], [tx('Сумма балансов', 'Total balance'), `${fmt(summary.totalBalance)} ₽`], [tx('Потрачено всего', 'Total spent'), `${fmt(summary.totalSpent)} ₽`]
          ] as [string, string | number][]).map(([k, v]) => <div key={k}><small>{k}</small><b>{typeof v === 'number' ? fmt(v) : v}</b></div>)}</div> : <p className="admin-hint">…</p>}
          <button type="button" className="admin-ghost" onClick={() => adminPost<Record<string, number>>('/api/admin-stats', { action: 'summary' }).then(setSummary).catch(() => {})}>{tx('Обновить', 'Refresh')}</button>
        </section>
        <section className="admin-form panel">
          <h2><UserRound size={19}/>{tx('Карточка пользователя', 'User card')}</h2>
          <label>{t.userId}<input inputMode="numeric" value={cardId} onChange={e => setCardId(e.target.value.trim())} placeholder="123456789"/></label>
          <button type="button" className="primary-btn admin-submit" onClick={findUser}><Search size={17}/>{tx('Найти', 'Find')}</button>
          {cardId && <div className="ban-actions"><button type="button" className="mg-ghost danger" onClick={() => void banCall({ action: 'ban_user', telegramId: cardId }, tx('Забанен: ID, username, устройства и IP', 'Banned: ID, username, devices and IPs'))}>{tx('Забанить полностью', 'Ban completely')}</button><button type="button" className="mg-ghost" onClick={() => void banCall({ action: 'unban_user', telegramId: cardId }, tx('Разбанен', 'Unbanned'))}>{tx('Разбанить', 'Unban')}</button></div>}
          {userCard && <div className="adm-grid">{([
            [tx('Баланс', 'Balance'), `${fmt(Number(userCard.balance))} ₽`], [tx('Потрачено', 'Spent'), `${fmt(Number(userCard.spent))} ₽`], [tx('Покупок', 'Purchases'), fmt(Number(userCard.purchases))], [tx('Устройств', 'Devices'), fmt(Number(userCard.devices))],
            [tx('Подарков', 'Gifts'), fmt(Number(userCard.gifts))], [tx('В продаже', 'Listed'), fmt(Number(userCard.listed))], [tx('Записей истории', 'History rows'), fmt(Number(userCard.history))], [tx('Устройство', 'Device'), String(userCard.lastDevice || '—')]
          ] as [string, string][]).map(([k, v]) => <div key={k}><small>{k}</small><b>{v}</b></div>)}</div>}
          {userCard && <p className="admin-hint">{tx('ID подставлен во все формы ниже.', 'ID was filled into the forms below.')}</p>}
        </section>
        <section className="admin-form panel">
          <h2><Search size={19}/>{tx('Устройства и IP', 'Devices and IPs')}</h2>
          <label>{tx('Telegram ID или ID устройства', 'Telegram ID or device ID')}<input value={devQuery} onChange={e => setDevQuery(e.target.value.trim())} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void findDevices(); } }} placeholder="123456789"/></label>
          <button type="button" className="primary-btn admin-submit" onClick={findDevices}><Search size={17}/>{tx('Найти', 'Find')}</button>
          {devResult && (devResult.items.length === 0
            ? <p className="admin-hint">{tx('Ничего не найдено.', 'Nothing found.')}</p>
            : <div className="dev-list">
              {devResult.by === 'device' && <p className="admin-hint">{tx('Пользователей на этом устройстве', 'Users on this device')}: {new Set(devResult.items.map(d => d.telegramId)).size}</p>}
              {devResult.items.map(d => <div className="dev-card" key={`${d.telegramId}-${d.deviceId}`}>
                <div className="dev-head"><b>{d.label || tx('Устройство', 'Device')}</b><small>{dt(d.lastSeen)}</small></div>
                <dl className="dev-rows">
                  <div><dt>Telegram ID</dt><dd><code>{d.telegramId}</code>{d.username ? ` · @${d.username}` : ''}</dd></div>
                  <div><dt>{tx('ID устройства', 'Device ID')}</dt><dd><code>{d.deviceId}</code><button type="button" className="dev-copy" aria-label={tx('Скопировать ID устройства', 'Copy device ID')} onClick={() => copyText(d.deviceId)}><Check size={13}/></button></dd></div>
                  <div><dt>{tx('Последний IP', 'Last IP')}</dt><dd><code>{d.ip || '—'}</code>{d.place ? ` · ${d.place}` : ''}</dd></div>
                  <div><dt>{tx('Первый вход', 'First seen')}</dt><dd>{dt(d.firstSeen)}</dd></div>
                  {(d.screen || d.lang || d.tz) && <div><dt>{tx('Экран и язык', 'Screen and language')}</dt><dd>{[d.screen, d.lang, d.tz].filter(Boolean).join(' · ')}</dd></div>}
                  {d.ips.length > 0 && <div><dt>{tx('История IP', 'IP history')}</dt><dd className="dev-ips">{[...d.ips].reverse().map(i => <span key={`${i.ip}-${i.at}`}><code>{i.ip}</code><small>{dt(i.at)}</small></span>)}</dd></div>}
                </dl>
              </div>)}
            </div>)}
        </section>
        <form className="admin-form panel review-admin-form" onSubmit={addUserGifts}>
          <h2><Gift size={19}/>{tx('Зачислить подарок пользователю', 'Credit a gift to a user')}</h2>
          <label>{t.userId}<input required inputMode="numeric" pattern="[0-9]{1,15}" value={ugForm.telegramId} onChange={e => setUgForm(old => ({ ...old, telegramId: e.target.value.trim() }))} placeholder="123456789"/></label>
          <label>{tx('Ссылки на подарки (по одной на строку, до 10)', 'Gift links (one per line, up to 10)')}<textarea rows={3} required value={ugForm.links} onChange={e => setUgForm(old => ({ ...old, links: e.target.value }))} placeholder="https://t.me/nft/MoodPack-112928"/></label>
          <button className="primary-btn admin-submit" type="submit"><Plus size={17}/>{tx('Зачислить', 'Credit')}</button>
          {ugList.map(g => <div className="admin-hist-row" key={g.id}><span><b>{g.collection} #{g.number}</b><small>{g.price != null ? `${fmt(g.price)} ₽` : (tx('не в продаже', 'not for sale'))}</small></span><button type="button" aria-label="Delete" onClick={() => removeUserGift(g.id)}><Trash2 size={15}/></button></div>)}
        </form>
        <form className="admin-form panel review-admin-form" onSubmit={saveHistory}>
          <h2><ShoppingBag size={19}/>{tx('История пользователя', 'User history')}</h2>
          <label>{t.userId}<input required inputMode="numeric" pattern="[0-9]{1,15}" value={histForm.telegramId} onChange={e => setHistForm(old => ({ ...old, telegramId: e.target.value.trim() }))} placeholder="123456789"/></label>
          <div className="admin-rating-field"><div className="admin-rating-picker">{(['purchase', 'topup', 'profit'] as const).map(m => <button key={m} type="button" className={histForm.type === m ? 'rating-star selected' : 'rating-star'} style={{ width: 'auto', padding: '0 12px' }} onClick={() => setHistForm(old => ({ ...old, type: m }))}>{m === 'purchase' ? (tx('Покупка', 'Purchase')) : m === 'topup' ? (tx('Пополнение', 'Top-up')) : (tx('Прибыль', 'Profit'))}</button>)}</div></div>
          {histForm.type === 'purchase' && <label>{tx('Ссылка на NFT', 'NFT link')}<input required value={histForm.link} onChange={e => setHistForm(old => ({ ...old, link: e.target.value }))} placeholder="https://t.me/nft/MoodPack-112928"/></label>}
          <label>{tx('Сумма, ₽', 'Amount, ₽')}<input required type="number" step="any" min="0" value={histForm.amount} onChange={e => setHistForm(old => ({ ...old, amount: e.target.value }))} placeholder="1900"/></label>
          <label>{t.reviewDate}<input type="datetime-local" required value={histForm.date} onChange={e => setHistForm(old => ({ ...old, date: e.target.value }))}/></label>
          <button className="primary-btn admin-submit" type="submit"><Plus size={17}/>{tx('Добавить запись', 'Add entry')}</button>
          <button type="button" className="admin-ghost" onClick={loadAdminHist}>{tx('Показать записи этого ID', 'Show entries for this ID')}</button>
          {adminHist.map(h => <div className="admin-hist-row" key={h.id}><span><b>{h.title}</b><small>{h.kind === 'operation' ? opLabel(h.opType) + ' · ' : ''}{fmt(h.amount)} ₽ · {dt(h.createdAt)}</small></span><button type="button" aria-label="Delete" onClick={() => deleteHistory(h.id)}><Trash2 size={15}/></button></div>)}
        </form>
        <form className="admin-form panel review-admin-form" onSubmit={saveStats}>
          <h2><Wallet size={19}/>{t.statsTitle}</h2>
          <label>{t.userId}<input required inputMode="numeric" pattern="[0-9]{1,15}" value={statsForm.telegramId} onChange={e => setStatsForm(old => ({ ...old, telegramId: e.target.value.trim() }))} placeholder="123456789"/></label>
          <div className="admin-rating-field"><div className="admin-rating-picker">{(['add', 'set'] as const).map(m => <button key={m} type="button" className={statsForm.mode === m ? 'rating-star selected' : 'rating-star'} style={{ width: 'auto', padding: '0 14px' }} onClick={() => setStatsForm(old => ({ ...old, mode: m }))}>{m === 'add' ? t.modeAdd : t.modeSet}</button>)}</div></div>
          <div className="admin-field-row">
            <label>{t.balance}<input type="number" step="any" value={statsForm.balance} onChange={e => setStatsForm(old => ({ ...old, balance: e.target.value }))} placeholder="0"/></label>
            <label>{t.spent}<input type="number" step="any" value={statsForm.spent} onChange={e => setStatsForm(old => ({ ...old, spent: e.target.value }))} placeholder="0"/></label>
            <label>{t.purchases}<input type="number" step="1" value={statsForm.purchases} onChange={e => setStatsForm(old => ({ ...old, purchases: e.target.value }))} placeholder="0"/></label>
          </div>
          <button className="primary-btn admin-submit" type="submit"><Plus size={17}/>{t.statsSave}</button>
        </form>
        <form className="admin-form panel review-admin-form" onSubmit={addReview}>
          <h2><MessageSquare size={19}/>{t.addReview}</h2>
          <label>{t.reviewUsername}<input required maxLength={40} value={reviewForm.username} onChange={e => setReviewForm(old => ({ ...old, username: e.target.value }))} placeholder={tx('Например, Alex', 'For example, Alex')}/></label>
          <div className="admin-rating-field"><span>{t.reviewRating}</span><div className="admin-rating-picker" role="radiogroup" aria-label={t.reviewRating}>{[1,2,3,4,5].map(star => <button key={star} type="button" role="radio" aria-checked={reviewForm.rating === star} aria-label={`${star} / 5`} className={star <= reviewForm.rating ? 'rating-star selected' : 'rating-star'} onClick={() => setReviewForm(old => ({ ...old, rating: star }))}><Star size={25} fill={star <= reviewForm.rating ? 'currentColor' : 'none'}/></button>)}</div></div>
          <label>{t.reviewDate}<input type="datetime-local" required value={reviewForm.date} onChange={e => setReviewForm(old => ({ ...old, date: e.target.value }))}/></label>
          <label>{t.reviewText}<textarea required maxLength={900} rows={4} value={reviewForm.text} onChange={e => setReviewForm(old => ({ ...old, text: e.target.value }))} placeholder={tx('Напиши текст отзыва…', 'Write the review…')}/></label>
          <button className="primary-btn admin-submit" type="submit"><Plus size={17}/>{t.saveReview}</button>
        </form>
        <section className="admin-list panel">
          <div className="admin-list-title"><h2>{t.reviewList}</h2><span className="count-pill">{reviews.length}</span></div>
          {reviews.map(review => <div className="admin-review-row" key={review.id}><span className="admin-review-copy"><b>{review.username} · {review.rating}/5 ★</b><small>{review.text}</small></span><button aria-label={`${t.delete} ${review.username}`} onClick={() => deleteReview(review.id)}><Trash2 size={16}/></button></div>)}
          {!reviews.length && <p className="admin-empty-note">{t.noReviews}</p>}
        </section>
      </section>}
    </main>

    {tab !== 'admin' && <nav className="bottom-nav" aria-label="Main navigation" style={{ '--i': Math.max(0, nav.findIndex(n => n.id === navTab)) } as React.CSSProperties}><span className="nav-lens" aria-hidden="true"/>
      {nav.map(item => { const Icon = item.icon; return <button key={item.id} className={navTab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => go(item.id)}><Icon size={20}/><span>{tx(item.ru, item.label)}</span></button>; })}
    </nav>}
    <footer className="footer">
      <a href={botUrl} target="_blank" rel="noreferrer">@Playerok_Guarantor_Bot <ExternalLink size={11}/></a>
      <span>Playerok</span>
    </footer>
    {!splashGone && <div className={splashVisible ? 'splash' : 'splash out'} aria-hidden="true">
      <i className="sp-orb a"/><i className="sp-orb b"/>
      <div className="splash-mark">
        <span className="sp-halo"/>
        <svg className="splash-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" className="splash-track"/><circle cx="50" cy="50" r="46" className="splash-arc"/></svg>
        <img src="/playerok-symbol.png" alt=""/>
        <span className="sp-dot d1"/><span className="sp-dot d2"/><span className="sp-dot d3"/>
      </div>
      <b className="splash-name">PLAYEROK</b>
      <small className="splash-tag">{tx('Маркетплейс подарков', 'Gift marketplace')}</small>
      <div className="splash-status"><span>{tx('Подключаемся', 'Connecting')}</span><span>{tx('Загружаем подарки', 'Loading gifts')}</span><span>{tx('Почти готово', 'Almost ready')}</span></div>
      <div className="splash-bar"><i style={{ width: `${pct}%` }}/></div>
      <span className="splash-pct">{Math.round(pct)}%</span>
    </div>}
    {!onboarded && profileLoaded && splashGone && <div className="onboard-back"><div className="onboard-card" role="dialog">
      <div className="onboard-logo"><img src="/playerok-symbol.png" alt=""/></div>
      <h2>{tx('Добро пожаловать в Playerok', 'Welcome to Playerok')}</h2>
      <p>{tx('Выберите язык и валюту. Позже их можно изменить в профиле.', 'Choose your language and currency. You can change them later in the profile.')}</p>
      <small>{tx('Язык', 'Language')}</small>
      <div className="chips">{LANG_LIST.map(([c, n]) => <button type="button" key={c} className={lang === c ? 'on' : ''} onClick={() => chooseLang(c)}>{n}</button>)}</div>
      <small>{tx('Валюта', 'Currency')}</small>
      <div className="chips">{(['RUB', 'USD', 'GRAM'] as Currency[]).map(c => <button type="button" key={c} className={currency === c ? 'on' : ''} onClick={() => changeCurrency(c)}>{c === 'RUB' ? '₽ RUB' : c === 'USD' ? '$ USD' : 'GRAM'}</button>)}</div>
      <button type="button" className="primary-btn" onClick={finishOnboarding}>{tx('Продолжить', 'Continue')}</button>
    </div></div>}
    {up.result && <div className="modal-back" onClick={closeUpgrade}><div className={`modal-card up-result ${up.result.win ? 'is-win' : 'is-lose'}`} role="dialog" onClick={e => e.stopPropagation()}>
      {up.result.win && <div className="confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <span key={i} style={{ '--i': i } as React.CSSProperties}/>)}</div>}
      <div className={up.result.win ? 'up-badge win' : 'up-badge lose'}>{up.result.win ? <Trophy size={26}/> : <X size={26}/>}</div>
      <h3>{up.result.win ? tx('Вы выиграли!', 'You won!') : tx('Не повезло', 'Better luck next time')}</h3>
      <GiftImg className="up-result-img" src={up.result.win ? up.result.target.image : up.result.stake.image}/>
      <p><b>{(up.result.win ? up.result.target : up.result.stake).collection} #{(up.result.win ? up.result.target : up.result.stake).number}</b><br/>{up.result.win ? tx('Подарок уже в «Мои подарки»', 'The gift is now in My gifts') : tx('Ваш NFT остался у маркета', 'Your NFT stayed with the market')}</p>
      <small>{tx('Шанс', 'Chance')} {up.result.chance}% · {tx('выпало', 'roll')} {up.result.roll.toFixed(2)}</small>
      <button type="button" className="primary-btn" onClick={closeUpgrade}><Rocket size={16}/>{tx('Играть снова', 'Play again')}</button>
      {up.result.win && <button type="button" className="primary-btn modal-alt" onClick={() => { closeUpgrade(); setGame(null); go('gifts'); }}>{tx('Мои подарки', 'My gifts')}</button>}
    </div></div>}
    {confirmBuy && <div className="modal-back" onClick={() => !buying && setConfirmBuy(null)}><div className="modal-card buy-confirm" role="dialog" onClick={e => e.stopPropagation()}>
      <button className="modal-x" aria-label="Close" disabled={buying} onClick={() => setConfirmBuy(null)}><X size={16}/></button>
      <div className="buy-art"><GiftImg src={confirmBuy.image}/></div>
      <h3>{confirmBuy.collection} #{confirmBuy.number}</h3>
      <dl className="buy-lines">
        <div><dt>{tx('Цена', 'Price')}</dt><dd>{money(confirmBuy.price ?? 0)}</dd></div>
        <div><dt>{tx('Ваш баланс', 'Your balance')}</dt><dd>{money(stats.balance)}</dd></div>
        <div><dt>{tx('Баланс после покупки', 'Balance after purchase')}</dt><dd>{money(Math.max(0, stats.balance - (confirmBuy.price ?? 0)))}</dd></div>
      </dl>
      {buyMsg && <p className="up-hint warn">{buyMsg}</p>}
      <SlideToConfirm label={tx('Проведите, чтобы купить', 'Slide to buy')} doneLabel={tx('Покупаем…', 'Purchasing')} busy={buying} disabled={buyLocked && !buying} onConfirm={confirmPurchase} icon={<ShoppingBag size={20}/>}/>
      <small className="buy-note">{tx('Подарок сразу появится в «Мои подарки».', 'The gift will appear in My gifts right away.')}</small>
    </div></div>}
    {ct.result && <div className="modal-back" onClick={() => setCt(o => ({ ...o, result: null }))}><div className="modal-card up-result" role="dialog" onClick={e => e.stopPropagation()}>
      <div className="up-badge win"><Layers size={26}/></div>
      <h3>{tx('Контракт выполнен', 'Contract completed')}</h3>
      <GiftImg className="up-result-img" src={ct.result.target.image}/>
      <p><b>{ct.result.target.collection} #{ct.result.target.number}</b><br/>{tx('Подарок уже в «Мои подарки»', 'The gift is now in My gifts')}</p>
      <small>{tx('Отдано', 'Given')} {money(ct.result.total)} · {tx('получено', 'received')} {money(ct.result.targetPrice)}</small>
      <small>{tx('Пул наград', 'Reward pool')}: {ct.result.pool.count} · #{ct.result.fair.nonce} · {ct.result.fair.hash?.slice(0, 10)}…</small>
      <button type="button" className="primary-btn" onClick={() => setCt(o => ({ ...o, result: null }))}>{tx('Закрыть', 'Close')}</button>
      <button type="button" className="primary-btn modal-alt" onClick={() => { setCt(o => ({ ...o, result: null })); setGame(null); go('gifts'); }}>{tx('Мои подарки', 'My gifts')}</button>
    </div></div>}
    {fair.open && <div className="modal-back" onClick={closeFair}><div className="modal-card fair-modal" role="dialog" onClick={e => e.stopPropagation()}>
      <button type="button" className="modal-x" aria-label="Close" onClick={closeFair}><X size={16}/></button>
      <div className="modal-icon"><ShieldCheck size={24}/></div>
      <h3>Provably Fair</h3>
      <p>{tx('Результат каждой игры считается из секретного сида сервера. Его хеш виден заранее, сам сид раскрывается после смены, и вы можете проверить любую игру.', 'Every result is computed from a secret server seed. Its hash is shown in advance, the seed itself is revealed when you rotate it, and you can verify any game.')}</p>
      {fair.state && <div className="fair-box">
        <small>{tx('Хеш серверного сида (SHA-256)', 'Server seed hash (SHA-256)')}</small><code>{fair.state.hash}</code>
        <small>{tx('Ваш клиентский сид', 'Your client seed')}</small>
        <div className="fair-row"><input maxLength={32} value={fair.seedInput} onChange={e => setFair(o => ({ ...o, seedInput: e.target.value }))}/><button type="button" onClick={saveClientSeed}>OK</button></div>
        <small>{tx('Игр на этом сиде', 'Games on this seed')}: {fair.state.nonce}</small>
        <button type="button" className="admin-ghost" disabled={fair.busy} onClick={rotateSeed}>{tx('Сменить сид и раскрыть старый', 'Rotate seed and reveal the old one')}</button>
        {fair.state.revealed.slice(0, 3).map(r => <div className="fair-rev" key={r.hash}><small>{tx('Раскрытый сид', 'Revealed seed')} · {r.games} {tx('игр', 'games')} · {r.clientSeed}</small><code>{r.serverSeed}</code></div>)}
      </div>}
      <h4>{tx('Проверка игры', 'Verify a game')}</h4>
      <div className="fair-form">
        <input placeholder={tx('Серверный сид (раскрытый)', 'Server seed (revealed)')} value={fair.v.serverSeed} onChange={e => setFair(o => ({ ...o, v: { ...o.v, serverSeed: e.target.value } }))}/>
        <input placeholder={tx('Клиентский сид', 'Client seed')} value={fair.v.clientSeed} onChange={e => setFair(o => ({ ...o, v: { ...o.v, clientSeed: e.target.value } }))}/>
        <div className="fair-row"><input type="number" min="0" placeholder="nonce" value={fair.v.nonce} onChange={e => setFair(o => ({ ...o, v: { ...o.v, nonce: e.target.value } }))}/>
          <select value={fair.v.game} onChange={e => setFair(o => ({ ...o, v: { ...o.v, game: e.target.value } }))}><option value="upgrade">Upgrade</option><option value="crash">Crash</option><option value="contract">Contract</option></select></div>
        <button type="button" className="primary-btn" onClick={verifyFair}>{tx('Проверить', 'Verify')}</button>
      </div>
      {fair.note && <p className="up-hint">{fair.note}</p>}
      {fair.out && <pre className="fair-out">{fair.out}</pre>}
      <small className="fair-formula">f = HMAC-SHA256(serverSeed, clientSeed:nonce:game:0) → 52 bit / 2^52</small>
    </div></div>}
    {buyGift && <div className="modal-back" onClick={() => setBuyGift(null)}><div className="modal-card" role="dialog" onClick={e => e.stopPropagation()}>
      <button className="modal-x" aria-label="Close" onClick={() => setBuyGift(null)}><X size={16}/></button>
      <div className="modal-icon"><Wallet size={24}/></div>
      <h3>{tx('Недостаточно средств на балансе', 'Insufficient balance')}</h3>
      <p>{tx('Цена', 'Price')}: {money(buyGift.price ?? 0)} · {tx('ваш баланс', 'your balance')}: {money(stats.balance)}. {tx('Пополните баланс через бота или менеджера.', 'Top up via the bot or the manager.')}</p>
      <a className="primary-btn" href={botUrl} target="_blank" rel="noreferrer"><ShieldCheck size={16}/>{tx('Пополнить через бота', 'Top up via bot')}</a>
      <a className="primary-btn modal-alt" href={manager.url} target="_blank" rel="noreferrer"><UserRound size={16}/>{tx('Написать менеджеру', 'Contact manager')} @{manager.username}</a>
    </div></div>}
    {toast && <div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App/>);
