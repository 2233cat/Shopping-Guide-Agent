import { Product, ProductCategory } from './types';

/**
 * 模拟商品数据库 — 24条商品数据
 * 覆盖礼品场景（美妆/数码/服饰/食品）和3C场景（笔记本/手机/配件）
 */
export const productDB: Product[] = [
  // ==================== 美妆类 (送礼场景) ====================
  {
    id: 'b001',
    name: 'Dior 花漾甜心淡香水 50ml',
    brand: 'Dior',
    category: 'beauty' as ProductCategory,
    subCategory: '香水',
    price: 860,
    originalPrice: 1080,
    image: '💐',
    tags: ['香水', '大牌', '送礼', '女友'],
    specs: { '品牌': 'Dior', '规格': '50ml', '香型': '花香调', '适用人群': '女性' },
    rating: 4.8,
    salesCount: 52300,
    scores: { aesthetics: 9.5, reputation: 9.0, practicality: 7.0, performance: 7.5, brandValue: 9.5, afterSales: 8.0 },
    description: '经典花香调，清新甜美，适合年轻女性日常使用',
  },
  {
    id: 'b002',
    name: 'SK-II 神仙水 230ml 护肤精华露',
    brand: 'SK-II',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 1370,
    originalPrice: 1590,
    image: '✨',
    tags: ['护肤品', '精华', '大牌', '送礼', '女友', '长辈'],
    specs: { '品牌': 'SK-II', '规格': '230ml', '功效': '保湿提亮', '适用肤质': '所有肤质' },
    rating: 4.9,
    salesCount: 89100,
    scores: { aesthetics: 8.5, reputation: 9.5, practicality: 8.5, performance: 9.0, brandValue: 9.5, afterSales: 8.0 },
    description: 'PITERA™经典成分，改善肌肤状态，送礼佳品',
  },
  {
    id: 'b003',
    name: 'YSL 小金条口红 #21 复古正红',
    brand: 'YSL',
    category: 'beauty' as ProductCategory,
    subCategory: '口红',
    price: 350,
    originalPrice: 390,
    image: '💄',
    tags: ['口红', '美妆', '送礼', '女友', '轻奢'],
    specs: { '品牌': 'YSL', '色号': '#21', '质地': '哑光', '持久度': '8小时' },
    rating: 4.7,
    salesCount: 125000,
    scores: { aesthetics: 9.5, reputation: 9.0, practicality: 7.5, performance: 8.0, brandValue: 9.0, afterSales: 7.0 },
    description: '经典复古正红，高级哑光质感，显白不挑皮',
  },
  {
    id: 'b004',
    name: 'Lamer 海蓝之谜 修护精萃液 150ml',
    brand: 'Lamer',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 2450,
    originalPrice: 2680,
    image: '🌟',
    tags: ['护肤品', '高端', '送礼', '女友', '长辈'],
    specs: { '品牌': 'Lamer', '规格': '150ml', '功效': '修护保湿', '适用肤质': '所有肤质' },
    rating: 4.9,
    salesCount: 34200,
    scores: { aesthetics: 9.0, reputation: 9.5, practicality: 8.0, performance: 9.5, brandValue: 10, afterSales: 9.0 },
    description: '奢华护肤体验，修护肌肤屏障，高端送礼首选',
  },
  {
    id: 'b005',
    name: '完美日记 十二色眼影盘 赤狐盘',
    brand: '完美日记',
    category: 'beauty' as ProductCategory,
    subCategory: '彩妆',
    price: 129,
    originalPrice: 199,
    image: '🎨',
    tags: ['彩妆', '眼影', '平价', '送礼', '学生'],
    specs: { '品牌': '完美日记', '色数': '12色', '质地': '粉质', '风格': '暖棕调' },
    rating: 4.5,
    salesCount: 256000,
    scores: { aesthetics: 8.5, reputation: 7.5, practicality: 8.5, performance: 7.5, brandValue: 7.0, afterSales: 7.0 },
    description: '高性价比国货眼影，配色日常实用，适合学生党',
  },
  {
    id: 'b006',
    name: 'Jo Malone 蓝风铃香水 30ml',
    brand: 'Jo Malone',
    category: 'beauty' as ProductCategory,
    subCategory: '香水',
    price: 620,
    originalPrice: 720,
    image: '🔮',
    tags: ['香水', '轻奢', '送礼', '女友', '清新'],
    specs: { '品牌': 'Jo Malone', '规格': '30ml', '香型': '花果香', '适用人群': '女性' },
    rating: 4.8,
    salesCount: 67800,
    scores: { aesthetics: 9.0, reputation: 9.0, practicality: 7.0, performance: 7.5, brandValue: 9.0, afterSales: 7.5 },
    description: '清新蓝风铃花香，文艺气质，适合温柔系女生',
  },

  // ==================== 平价美妆/护肤类 (≤300, 补足低价位送礼场景) ====================
  {
    id: 'b007',
    name: '珂润 润浸保湿洁面泡沫 150ml',
    brand: '珂润',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 89,
    originalPrice: 119,
    image: '🧼',
    tags: ['洁面', '敏感肌', '平价', '实用'],
    specs: { '品牌': '珂润', '规格': '150ml', '功效': '温和清洁', '适用肤质': '敏感肌/干皮' },
    rating: 4.8,
    salesCount: 89200,
    scores: { aesthetics: 7.5, reputation: 9.0, practicality: 9.5, performance: 8.5, brandValue: 7.5, afterSales: 7.5 },
    description: '氨基酸洁面，温和不紧绷，敏感肌友好',
  },
  {
    id: 'b008',
    name: '敷尔佳 医用透明质酸钠修复贴(白膜)',
    brand: '敷尔佳',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 78,
    originalPrice: 98,
    image: '🎭',
    tags: ['面膜', '医美', '修复', '平价'],
    specs: { '品牌': '敷尔佳', '规格': '5片/盒', '功效': '修护保湿', '适用肤质': '所有肤质' },
    rating: 4.9,
    salesCount: 320000,
    scores: { aesthetics: 7.0, reputation: 9.5, practicality: 9.0, performance: 8.5, brandValue: 7.5, afterSales: 7.5 },
    description: '医美术后修复面膜，全网爆款，敏感肌救星',
  },
  {
    id: 'b009',
    name: '薇诺娜 舒敏保湿特护霜 50g',
    brand: '薇诺娜',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 128,
    originalPrice: 158,
    image: '🧴',
    tags: ['面霜', '敏感肌', '护肤', '平价'],
    specs: { '品牌': '薇诺娜', '规格': '50g', '功效': '舒敏保湿', '适用肤质': '敏感肌' },
    rating: 4.9,
    salesCount: 210000,
    scores: { aesthetics: 7.5, reputation: 9.5, practicality: 9.0, performance: 8.5, brandValue: 8.0, afterSales: 8.0 },
    description: '敏感肌口碑面霜，舒敏修护屏障，长期回购',
  },
  {
    id: 'b010',
    name: '悦诗风吟 绿茶籽精萃精华 80ml',
    brand: '悦诗风吟',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 135,
    originalPrice: 175,
    image: '💧',
    tags: ['精华', '补水', '学生', '平价'],
    specs: { '品牌': '悦诗风吟', '规格': '80ml', '功效': '补水保湿', '适用肤质': '所有肤质' },
    rating: 4.6,
    salesCount: 67000,
    scores: { aesthetics: 8.0, reputation: 8.0, practicality: 8.5, performance: 7.5, brandValue: 7.5, afterSales: 7.0 },
    description: '绿茶籽精华，基础补水入门款，学生党友好',
  },
  {
    id: 'b011',
    name: '珀莱雅 双抗精华 2.0 30ml',
    brand: '珀莱雅',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 239,
    originalPrice: 299,
    image: '🌟',
    tags: ['精华', '抗老', '国货', '性价比'],
    specs: { '品牌': '珀莱雅', '规格': '30ml', '功效': '抗氧抗糖', '适用肤质': '所有肤质' },
    rating: 4.8,
    salesCount: 178000,
    scores: { aesthetics: 8.0, reputation: 9.0, practicality: 8.5, performance: 8.5, brandValue: 8.0, afterSales: 7.5 },
    description: '双抗精华，抗氧抗糖，国货抗老爆款',
  },
  {
    id: 'b012',
    name: '兰芝 夜间修护睡眠面膜 70ml',
    brand: '兰芝',
    category: 'beauty' as ProductCategory,
    subCategory: '护肤品',
    price: 199,
    originalPrice: 238,
    image: '🌙',
    tags: ['面膜', '护肤', '补水', '平价', '女友'],
    specs: { '品牌': '兰芝', '规格': '70ml', '功效': '夜间修护', '适用肤质': '所有肤质' },
    rating: 4.7,
    salesCount: 156000,
    scores: { aesthetics: 8.0, reputation: 8.5, practicality: 9.0, performance: 8.0, brandValue: 8.0, afterSales: 7.5 },
    description: '睡眠面膜，免洗补水，懒人护肤必备',
  },
  {
    id: 'b013',
    name: '花西子 空气蜜粉 03 8.5g',
    brand: '花西子',
    category: 'beauty' as ProductCategory,
    subCategory: '彩妆',
    price: 129,
    originalPrice: 169,
    image: '✨',
    tags: ['彩妆', '蜜粉', '国货', '颜值'],
    specs: { '品牌': '花西子', '规格': '8.5g', '妆效': '柔焦控油', '色号': '03' },
    rating: 4.7,
    salesCount: 143000,
    scores: { aesthetics: 9.0, reputation: 8.5, practicality: 8.5, performance: 8.0, brandValue: 8.0, afterSales: 7.0 },
    description: '国风包装，柔焦定妆，控油持妆一整天',
  },
  {
    id: 'b014',
    name: '3CE 丝绒唇釉 #Taupe',
    brand: '3CE',
    category: 'beauty' as ProductCategory,
    subCategory: '口红',
    price: 99,
    originalPrice: 120,
    image: '💄',
    tags: ['口红', '美妆', '平价', '女友'],
    specs: { '品牌': '3CE', '色号': '#Taupe', '质地': '丝绒', '持久度': '6小时' },
    rating: 4.6,
    salesCount: 96000,
    scores: { aesthetics: 8.5, reputation: 8.0, practicality: 7.5, performance: 7.5, brandValue: 7.5, afterSales: 7.0 },
    description: '热门陶土色号，丝绒质地，平价显白之选',
  },

  // ==================== 数码类 (送礼场景) ====================
  {
    id: 'd001',
    name: 'Apple AirPods Pro (第二代)',
    brand: 'Apple',
    category: 'digital' as ProductCategory,
    subCategory: '耳机',
    price: 1799,
    originalPrice: 1899,
    image: '🎧',
    tags: ['耳机', '降噪', '苹果', '送礼', '男友', '同事'],
    specs: { '品牌': 'Apple', '类型': '真无线', '降噪': '主动降噪', '续航': '6+30h' },
    rating: 4.8,
    salesCount: 198000,
    scores: { aesthetics: 9.0, reputation: 9.0, practicality: 9.5, performance: 9.0, brandValue: 10, afterSales: 9.0 },
    description: 'H2芯片加持，自适应降噪，苹果生态无缝体验',
  },
  {
    id: 'd002',
    name: 'Sony WH-1000XM5 头戴式降噪耳机',
    brand: 'Sony',
    category: 'digital' as ProductCategory,
    subCategory: '耳机',
    price: 2299,
    originalPrice: 2999,
    image: '🎵',
    tags: ['耳机', '降噪', 'Sony', '送礼', '男友', '音质'],
    specs: { '品牌': 'Sony', '类型': '头戴式', '降噪': '行业顶级', '续航': '30h' },
    rating: 4.9,
    salesCount: 87300,
    scores: { aesthetics: 8.5, reputation: 9.5, practicality: 9.0, performance: 9.5, brandValue: 9.0, afterSales: 8.5 },
    description: '降噪标杆，Hi-Res音质，长时间佩戴舒适',
  },
  {
    id: 'd003',
    name: 'Kindle Paperwhite 第11代 8GB',
    brand: 'Amazon',
    category: 'digital' as ProductCategory,
    subCategory: '电子书',
    price: 899,
    originalPrice: 1068,
    image: '📖',
    tags: ['电子书', '阅读', '送礼', '学生', '实用'],
    specs: { '品牌': 'Amazon', '屏幕': '6.8英寸', '存储': '8GB', '防水': 'IPX8' },
    rating: 4.7,
    salesCount: 45600,
    scores: { aesthetics: 8.0, reputation: 8.5, practicality: 9.0, performance: 8.0, brandValue: 8.5, afterSales: 7.5 },
    description: '护眼阅读神器，超长续航，适合阅读爱好者',
  },
  {
    id: 'd004',
    name: '大疆 DJI Pocket 3 口袋相机',
    brand: 'DJI',
    category: 'digital' as ProductCategory,
    subCategory: '相机',
    price: 3499,
    originalPrice: 3699,
    image: '📷',
    tags: ['相机', 'Vlog', '大疆', '送礼', '男友', '创意'],
    specs: { '品牌': 'DJI', '传感器': '1英寸CMOS', '视频': '4K/120fps', '防抖': '三轴云台' },
    rating: 4.8,
    salesCount: 32100,
    scores: { aesthetics: 9.0, reputation: 9.0, practicality: 8.5, performance: 9.5, brandValue: 9.0, afterSales: 8.5 },
    description: 'Vlog神器，一英寸大底，三轴防抖，记录生活',
  },

  // ==================== 服饰类 (送礼场景) ====================
  {
    id: 'c001',
    name: '鄂尔多斯 纯羊绒围巾 经典格纹',
    brand: '鄂尔多斯',
    category: 'clothing' as ProductCategory,
    subCategory: '围巾',
    price: 899,
    originalPrice: 1299,
    image: '🧣',
    tags: ['围巾', '羊绒', '保暖', '送礼', '父母', '长辈', '冬季'],
    specs: { '品牌': '鄂尔多斯', '材质': '100%山羊绒', '尺寸': '200×70cm', '风格': '格纹' },
    rating: 4.8,
    salesCount: 23400,
    scores: { aesthetics: 8.5, reputation: 9.0, practicality: 9.0, performance: 8.5, brandValue: 8.5, afterSales: 8.0 },
    description: '100%山羊绒，柔软亲肤，送长辈的暖心之选',
  },
  {
    id: 'c002',
    name: 'FILA 斐乐 情侣款连帽卫衣',
    brand: 'FILA',
    category: 'clothing' as ProductCategory,
    subCategory: '卫衣',
    price: 599,
    originalPrice: 980,
    image: '👕',
    tags: ['卫衣', '情侣', '运动', '送礼', '男友', '休闲'],
    specs: { '品牌': 'FILA', '材质': '纯棉', '尺码': 'S-XXL', '风格': '运动休闲' },
    rating: 4.6,
    salesCount: 56700,
    scores: { aesthetics: 8.0, reputation: 8.0, practicality: 9.0, performance: 7.5, brandValue: 8.0, afterSales: 7.5 },
    description: '经典LOGO印花，情侣款设计，日常百搭',
  },
  {
    id: 'c003',
    name: 'Coach 蔻驰 经典C字纹手提包',
    brand: 'Coach',
    category: 'clothing' as ProductCategory,
    subCategory: '包包',
    price: 2800,
    originalPrice: 4500,
    image: '👜',
    tags: ['包包', '轻奢', '送礼', '女友', '经典'],
    specs: { '品牌': 'Coach', '材质': '牛皮', '风格': '经典C纹', '类型': '手提/单肩' },
    rating: 4.7,
    salesCount: 18900,
    scores: { aesthetics: 9.0, reputation: 8.5, practicality: 8.0, performance: 8.0, brandValue: 9.0, afterSales: 8.5 },
    description: '轻奢入门首选，经典老花设计，百搭不挑人',
  },

  // ==================== 食品类 (送礼场景) ====================
  {
    id: 'f001',
    name: '良品铺子 坚果年货礼盒 1688g',
    brand: '良品铺子',
    category: 'food' as ProductCategory,
    subCategory: '坚果',
    price: 168,
    originalPrice: 238,
    image: '🥜',
    tags: ['坚果', '礼盒', '年货', '送礼', '父母', '实惠'],
    specs: { '品牌': '良品铺子', '重量': '1688g', '品类': '8种坚果', '包装': '礼盒装' },
    rating: 4.6,
    salesCount: 345000,
    scores: { aesthetics: 7.5, reputation: 8.0, practicality: 9.5, performance: 7.5, brandValue: 7.5, afterSales: 7.0 },
    description: '8种坚果组合，精美礼盒，走亲访友必备',
  },
  {
    id: 'f002',
    name: 'Godiva 歌帝梵 金装巧克力礼盒 24粒',
    brand: 'Godiva',
    category: 'food' as ProductCategory,
    subCategory: '巧克力',
    price: 388,
    originalPrice: 458,
    image: '🍫',
    tags: ['巧克力', '礼盒', '高端', '送礼', '女友', '情人节'],
    specs: { '品牌': 'Godiva', '数量': '24粒', '口味': '多口味', '产地': '比利时' },
    rating: 4.8,
    salesCount: 78300,
    scores: { aesthetics: 9.5, reputation: 9.0, practicality: 6.0, performance: 7.0, brandValue: 9.5, afterSales: 7.5 },
    description: '比利时进口，丝滑口感，约会送礼满分选择',
  },

  // ==================== 笔记本类 (3C比价场景) ====================
  {
    id: 'l001',
    name: '联想 拯救者 Y9000P 2024 i9-14900HX RTX4060',
    brand: '联想',
    category: 'laptop' as ProductCategory,
    subCategory: '游戏本',
    price: 6999,
    originalPrice: 8499,
    image: '💻',
    tags: ['游戏本', '高性能', '联想', 'RTX4060', 'i9'],
    specs: { 'CPU': 'i9-14900HX', 'GPU': 'RTX4060 8G', '内存': '16GB DDR5', '屏幕': '16英寸 2.5K 240Hz' },
    rating: 4.7,
    salesCount: 45600,
    scores: { aesthetics: 8.0, reputation: 8.5, practicality: 8.0, performance: 9.5, brandValue: 8.5, afterSales: 9.0 },
    description: '240Hz高刷电竞屏，满血RTX4060，游戏生产力兼顾',
  },
  {
    id: 'l002',
    name: 'ROG 魔霸新锐 2024 i7-14650HX RTX4060',
    brand: 'ROG',
    category: 'laptop' as ProductCategory,
    subCategory: '游戏本',
    price: 6499,
    originalPrice: 7999,
    image: '🎮',
    tags: ['游戏本', 'ROG', '高性能', 'RTX4060', 'i7'],
    specs: { 'CPU': 'i7-14650HX', 'GPU': 'RTX4060 8G', '内存': '16GB DDR5', '屏幕': '16英寸 2.5K 165Hz' },
    rating: 4.6,
    salesCount: 32100,
    scores: { aesthetics: 9.0, reputation: 8.5, practicality: 8.0, performance: 9.0, brandValue: 9.0, afterSales: 8.0 },
    description: 'ROG信仰加持，RGB灯效酷炫，电竞玩家首选',
  },
  {
    id: 'l003',
    name: '惠普 暗影精灵10 i7-13620H RTX4060',
    brand: '惠普',
    category: 'laptop' as ProductCategory,
    subCategory: '游戏本',
    price: 5799,
    originalPrice: 6999,
    image: '🖥️',
    tags: ['游戏本', '惠普', '性价比', 'RTX4060', 'i7'],
    specs: { 'CPU': 'i7-13620H', 'GPU': 'RTX4060 8G', '内存': '16GB DDR5', '屏幕': '16.1英寸 FHD 165Hz' },
    rating: 4.5,
    salesCount: 28900,
    scores: { aesthetics: 7.5, reputation: 8.0, practicality: 8.5, performance: 8.5, brandValue: 8.0, afterSales: 8.5 },
    description: '性价比之选，一线品牌游戏本，学生党友好',
  },
  {
    id: 'l004',
    name: 'MacBook Air 15英寸 M3 8GB+256GB',
    brand: 'Apple',
    category: 'laptop' as ProductCategory,
    subCategory: '轻薄本',
    price: 8999,
    originalPrice: 9499,
    image: '🍎',
    tags: ['轻薄本', '苹果', 'M3', '办公', '续航'],
    specs: { 'CPU': 'Apple M3', 'GPU': '10核GPU', '内存': '8GB', '屏幕': '15.3英寸 Liquid Retina' },
    rating: 4.8,
    salesCount: 67800,
    scores: { aesthetics: 9.5, reputation: 9.0, practicality: 8.5, performance: 8.0, brandValue: 10, afterSales: 9.0 },
    description: '极致轻薄，18h续航，生态无缝，办公学习利器',
  },
  {
    id: 'l005',
    name: '华为 MateBook 14 2024 Ultra 5 16GB+1TB',
    brand: '华为',
    category: 'laptop' as ProductCategory,
    subCategory: '轻薄本',
    price: 5699,
    originalPrice: 6199,
    image: '📱',
    tags: ['轻薄本', '华为', '触屏', '办公', '学生'],
    specs: { 'CPU': 'Ultra 5 125H', 'GPU': 'Arc核显', '内存': '16GB', '屏幕': '14.2英寸 2.8K OLED触屏' },
    rating: 4.7,
    salesCount: 42300,
    scores: { aesthetics: 9.0, reputation: 8.5, practicality: 9.0, performance: 7.5, brandValue: 8.5, afterSales: 8.5 },
    description: '2.8K OLED触屏，多屏协同，华为生态用户首选',
  },
  {
    id: 'l006',
    name: '机械革命 极光Pro i7-12650H RTX4060',
    brand: '机械革命',
    category: 'laptop' as ProductCategory,
    subCategory: '游戏本',
    price: 4999,
    originalPrice: 6299,
    image: '⚡',
    tags: ['游戏本', '机械革命', '极致性价比', 'RTX4060', 'i7'],
    specs: { 'CPU': 'i7-12650H', 'GPU': 'RTX4060 8G', '内存': '16GB DDR4', '屏幕': '15.6英寸 2.5K 165Hz' },
    rating: 4.4,
    salesCount: 19800,
    scores: { aesthetics: 7.0, reputation: 7.5, practicality: 9.0, performance: 8.5, brandValue: 6.5, afterSales: 6.5 },
    description: '极致性价比，RTX4060最低价之选，适合预算党',
  },

  // ==================== 手机类 (3C比价场景) ====================
  {
    id: 'p001',
    name: 'iPhone 15 Pro 256GB 原色钛金属',
    brand: 'Apple',
    category: 'phone' as ProductCategory,
    subCategory: '旗舰手机',
    price: 7999,
    originalPrice: 8999,
    image: '📱',
    tags: ['手机', '苹果', '旗舰', 'A17 Pro', '拍照'],
    specs: { '芯片': 'A17 Pro', '屏幕': '6.1英寸 ProMotion', '摄像头': '48MP三摄', '接口': 'USB-C' },
    rating: 4.8,
    salesCount: 234000,
    scores: { aesthetics: 9.5, reputation: 9.5, practicality: 9.0, performance: 9.5, brandValue: 10, afterSales: 9.0 },
    description: 'A17 Pro芯片，钛金属机身，专业级影像系统',
  },
  {
    id: 'p002',
    name: 'Xiaomi 14 Pro 骁龙8Gen3 12+256GB',
    brand: '小米',
    category: 'phone' as ProductCategory,
    subCategory: '旗舰手机',
    price: 4599,
    originalPrice: 4999,
    image: '📲',
    tags: ['手机', '小米', '旗舰', '骁龙8Gen3', '徕卡'],
    specs: { '芯片': '骁龙8Gen3', '屏幕': '6.73英寸 2K LTPO', '摄像头': '徕卡50MP三摄', '充电': '120W有线+50W无线' },
    rating: 4.7,
    salesCount: 89700,
    scores: { aesthetics: 8.5, reputation: 8.5, practicality: 9.0, performance: 9.5, brandValue: 8.0, afterSales: 8.0 },
    description: '骁龙8Gen3+徕卡影像，120W秒充，安卓旗舰标杆',
  },

  // ==================== 家居类 (补充场景) ====================
  {
    id: 'h001',
    name: '戴森 V15 Detect 无线吸尘器',
    brand: 'Dyson',
    category: 'home' as ProductCategory,
    subCategory: '清洁电器',
    price: 4490,
    originalPrice: 5490,
    image: '🧹',
    tags: ['吸尘器', '戴森', '实用', '送礼', '父母', '家居'],
    specs: { '品牌': 'Dyson', '吸力': '240AW', '续航': '60min', '特色': '激光探测微尘' },
    rating: 4.8,
    salesCount: 56700,
    scores: { aesthetics: 9.0, reputation: 9.5, practicality: 9.5, performance: 9.5, brandValue: 9.5, afterSales: 8.5 },
    description: '激光探测微尘，智能显示颗粒物，家居清洁革命',
  },
];

// ==================== 辅助查询函数 ====================

/** 按品类筛选商品 */
export function getProductsByCategory(category: string): Product[] {
  return productDB.filter((p) => p.category === category || p.subCategory === category);
}

/** 按价格区间筛选 */
export function getProductsByPriceRange(min: number, max: number): Product[] {
  return productDB.filter((p) => p.price >= min && p.price <= max);
}

/** 按标签筛选 */
export function getProductsByTags(tags: string[]): Product[] {
  if (tags.length === 0) return productDB;
  return productDB.filter((p) =>
    tags.some((t) => p.tags.includes(t))
  );
}

/** 按多条件筛选 */
/** 商品过滤条件 (Mock 数据与真实数据集共用) */
export interface ProductFilters {
  /**
   * 精确商品词 (如"口红""戴森吹风机""RTX4060")。
   * 有值时按**商品名/子类目/品牌**做子串匹配 —— 这是"用户明确说了要什么"的路径，
   * 与 categories 的"按类目泛查"是两种语义，不要混着用。
   */
  keyword?: string;
  categories?: string[];
  tags?: string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
}

/** 标签命中数低于这个值就认为"标签没起到筛选作用"，退回只按品类/价格过滤 */
const MIN_TAG_HITS = 3;

/**
 * 标签匹配 (双向包含 + 标题兜底)。
 *
 * 双向包含是必需的: 意图侧产出"游戏本"，真实京东商品打的标签是"游戏"，
 * 单向 `p.tags.includes(t)` 会让两边永远对不上。
 */
function matchesTag(p: Product, tag: string): boolean {
  if (p.tags.some((pt) => pt.includes(tag) || tag.includes(pt))) return true;
  return p.name.includes(tag) || p.subCategory.includes(tag);
}

/**
 * 短词不做标题匹配的阈值。
 *
 * 中文没有词边界，两字词在标题里会**跨词误命中** —— 实测搜"口红"时
 * "进**口红**酒"(进口+红酒)、"进**口红**毛丹"都命中了，用户点名要口红
 * 却收到两瓶红酒。三字以上跨词概率低得多("吹风机""游戏机""笔记本")。
 *
 * 所以两字词只认结构化的类目/标签/品牌字段(这些是京东自己的类目名，
 * 不会跨词)，标题匹配只对三字以上的词开放。
 */
const MIN_NAME_MATCH_LEN = 3;

/** 精确商品词匹配: 结构化字段(类目/标签/品牌) + 长词的标题匹配 */
export function matchesKeyword(p: Product, keyword: string): boolean {
  if (p.subCategory.includes(keyword)) return true;
  if (p.brand.includes(keyword)) return true;
  if (p.tags.some((t) => t.includes(keyword))) return true;
  return keyword.length >= MIN_NAME_MATCH_LEN && p.name.includes(keyword);
}

/**
 * 通用过滤。
 * 抽在这里而不是各自实现，是为了让 Mock 数据与采集来的真实数据召回语义一致 ——
 * 否则换数据源会让 CoT 的排序表现看起来"变了"，实际只是过滤规则不同。
 */
export function filterProducts(products: Product[], filters: ProductFilters): Product[] {
  let results = products;

  if (filters.categories && filters.categories.length > 0) {
    results = results.filter(
      (p) => filters.categories!.includes(p.category) || filters.categories!.includes(p.subCategory)
    );
  }

  // 精确商品词: 与标签不同，这是硬过滤 —— 用户说了"口红"就只给口红，
  // 一条都匹配不到时宁可返回空(由上层如实告知)，也不要退回同类的面膜。
  if (filters.keyword) {
    results = results.filter((p) => matchesKeyword(p, filters.keyword!));
  }

  if (filters.tags && filters.tags.length > 0) {
    // 标签是**偏好而非门槛**。硬过滤下真实数据集几乎必空:
    // 意图侧给"游戏本/高颜值"，京东商品打的标签是类目名(牙膏/面膜)+标题词，
    // 两边词表天然对不齐，硬筛会把整个真实数据集筛空，然后静默回退到 Mock ——
    // 用户看到的就是"明明有真实数据却全是假的"。命中不足 MIN_TAG_HITS 条时
    // 保留未命中项(排序阶段仍会因标签得分低而排在后面)，只是不再独占候选集。
    const tagged = results.filter((p) => filters.tags!.some((t) => matchesTag(p, t)));
    if (tagged.length >= MIN_TAG_HITS) {
      results = tagged;
    } else {
      const taggedSet = new Set(tagged);
      results = [...tagged, ...results.filter((p) => !taggedSet.has(p))];
    }
  }

  if (filters.minPrice !== undefined) {
    results = results.filter((p) => p.price >= filters.minPrice!);
  }

  if (filters.maxPrice !== undefined) {
    results = results.filter((p) => p.price <= filters.maxPrice!);
  }

  if (filters.minRating !== undefined) {
    results = results.filter((p) => p.rating >= filters.minRating!);
  }

  return results;
}

/** 按排序字段排序 (不改动入参数组) */
export function sortProductList(
  products: Product[],
  sortBy?: 'sales' | 'price_asc' | 'price_desc' | 'rating' | 'relevance'
): Product[] {
  const sorted = [...products];
  if (sortBy === 'sales') sorted.sort((a, b) => b.salesCount - a.salesCount);
  if (sortBy === 'price_asc') sorted.sort((a, b) => a.price - b.price);
  if (sortBy === 'price_desc') sorted.sort((a, b) => b.price - a.price);
  if (sortBy === 'rating') sorted.sort((a, b) => b.rating - a.rating);
  return sorted;
}

export function queryProducts(filters: ProductFilters): Product[] {
  return filterProducts(productDB, filters);
}

/** 获取热门商品 (按销量排序) */
export function getHotProducts(scenario?: string, limit: number = 5): Product[] {
  let pool = [...productDB];
  if (scenario === 'gift') {
    pool = pool.filter((p) => ['beauty', 'clothing', 'food', 'digital'].includes(p.category));
  } else if (scenario === '3c') {
    pool = pool.filter((p) => ['laptop', 'phone', 'digital'].includes(p.category));
  }
  return pool.sort((a, b) => b.salesCount - a.salesCount).slice(0, limit);
}
