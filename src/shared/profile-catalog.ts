// Single Source of Truth: Copyright-safe Profile Customizations v2 Catalog & Play-to-Unlock Engine.
// 100% backwards-compatible with every existing bannerTheme, profileBg, avatarFrame, avatarFrameGen,
// profileAccent, customBgUrl, customBannerUrl, and mediaCrop value.

export interface CosmeticDef {
  id: string;
  label: string;
  group: 'starter' | 'general' | 'special' | 'legacy-supporter' | 'custom';
  reqLabel: string;
  swatch?: string;
  packId?: string;
}

export interface SpecialProfilePack {
  id: string;
  name: string;
  subtitle: string;
  eraTag: string;
  frameId: string;
  bgId: string;
  bannerId: string;
  miniBgId: string;
  themeId: string;
  accent: string;
  titleId: string;
  titleLabel: string;
  palette: [string, string, string];
  s1Label: string;
  s2Label: string;
  s1Trophies: string[];
  s2Trophies: string[];
  s2MinScore?: number;
}

export interface UnlockedCosmetics {
  isSupporter: boolean;
  packsStage1: string[];
  packsStage2: string[];
  frames: string[];
  bgs: string[];
  banners: string[];
  miniBgs: string[];
  themes: string[];
  titles: string[];
  stats: {
    trophies: number;
    level: number;
    consoles: number;
    rooms: number;
    highScores: number;
  };
}

export const RASTER_BG_IDS: ReadonlySet<string> = new Set([
  'bg-armored', 'bg-dotmatrix', 'bg-outpost', 'bg-radio',
  'bg-lakeside', 'bg-nocturne', 'bg-midnight', 'bg-lacquer',
  'bg-gilded', 'bg-stonefuse', 'bg-clockwork', 'bg-manor',
  'night-rain', 'warm-dusk', 'vinyl-lounge', 'sakura-breeze',
  'forest-mist', 'arcade-bokeh',
]);

export const RASTER_MINI_BG_IDS: ReadonlySet<string> = new Set([
  'mini-armored', 'mini-dotmatrix', 'mini-outpost', 'mini-radio',
  'mini-lakeside', 'mini-nocturne', 'mini-midnight', 'mini-lacquer',
  'mini-gilded', 'mini-stonefuse', 'mini-clockwork', 'mini-manor',
  'mini-night-rain', 'mini-warm-dusk', 'mini-vinyl-lounge', 'mini-sakura-breeze',
  'mini-forest-mist', 'mini-arcade-bokeh',
]);

export const RASTER_BANNER_IDS: ReadonlySet<string> = new Set([
  'ban-armored', 'ban-dotmatrix', 'ban-outpost', 'ban-radio',
  'ban-lakeside', 'ban-nocturne', 'ban-midnight', 'ban-lacquer',
  'ban-gilded', 'ban-stonefuse', 'ban-clockwork', 'ban-manor',
  'ban-night-rain', 'ban-warm-dusk', 'ban-vinyl-lounge', 'ban-sakura-breeze',
  'ban-forest-mist', 'ban-arcade-bokeh',
]);

export const RASTER_FRAME_IDS: ReadonlySet<string> = new Set([
  'gs-armored', 'gs-dotmatrix', 'gs-outpost', 'gs-radio',
  'gs-lakeside', 'gs-nocturne', 'gs-midnight', 'gs-lacquer',
  'gs-gilded', 'gs-stonefuse', 'gs-clockwork', 'gs-manor',
]);

export const SPECIAL_PROFILE_PACKS: SpecialProfilePack[] = [
  {
    id: 'pack-armored',
    name: 'Desert Tank Corps',
    subtitle: 'Run-and-Gun Series',
    eraTag: 'Arcade',
    frameId: 'gs-armored',
    bgId: 'bg-armored',
    bannerId: 'ban-armored',
    miniBgId: 'mini-armored',
    themeId: 'olive-steel',
    accent: '#d99b26',
    titleId: 't-armored',
    titleLabel: 'Armored',
    palette: ['#454d38', '#d99b26', '#1e2219'],
    s1Label: 'Play an arcade run-and-gun classic',
    s2Label: '3 run-and-gun series or 25K+ score',
    s1Trophies: ['g_arc_mslug', 'm_rungun_trio'],
    s2Trophies: ['m_rungun_trio'],
    s2MinScore: 25000,
  },
  {
    id: 'pack-dotmatrix',
    name: 'Pocket Dot-Matrix',
    subtitle: 'Block Puzzle Series',
    eraTag: '8-Bit',
    frameId: 'gs-dotmatrix',
    bgId: 'bg-dotmatrix',
    bannerId: 'ban-dotmatrix',
    miniBgId: 'mini-dotmatrix',
    themeId: 'dmg-olive',
    accent: '#8fa354',
    titleId: 't-stacker',
    titleLabel: 'Block Stacker',
    palette: ['#706d64', '#8fa354', '#1a1e19'],
    s1Label: 'Play a falling-block puzzle classic',
    s2Label: 'Score 25,000+ or 3 puzzle classics',
    s1Trophies: ['g_nes_tetris', 'm_puzzle_brainiac'],
    s2Trophies: ['sk_tetris_25k', 'm_puzzle_brainiac'],
  },
  {
    id: 'pack-outpost',
    name: 'Jungle Outpost',
    subtitle: 'Commando Action',
    eraTag: '8-Bit',
    frameId: 'gs-outpost',
    bgId: 'bg-outpost',
    bannerId: 'ban-outpost',
    miniBgId: 'mini-outpost',
    themeId: 'outpost-pine',
    accent: '#c93b3b',
    titleId: 't-vanguard',
    titleLabel: '1-UP Vanguard',
    palette: ['#3e444a', '#b22c2c', '#141e19'],
    s1Label: 'Play a retro commando shooter',
    s2Label: 'Score 20,000+ or reach Stage 3',
    s1Trophies: ['g_nes_contra', 'sk_one_credit'],
    s2Trophies: ['sk_contra_20k', 'sk_contra_s3'],
  },
  {
    id: 'pack-radio',
    name: 'Tactical Radio 140.85',
    subtitle: 'Stealth Espionage',
    eraTag: '32-Bit',
    frameId: 'gs-radio',
    bgId: 'bg-radio',
    bannerId: 'ban-radio',
    miniBgId: 'mini-radio',
    themeId: 'radio-slate',
    accent: '#5ba89b',
    titleId: 't-signal',
    titleLabel: 'Signal Operative',
    palette: ['#1a2729', '#5ba89b', '#111c1d'],
    s1Label: 'Play a 32-bit stealth classic',
    s2Label: 'Play a 32-bit & 128-bit sequel',
    s1Trophies: ['g_ps1_mgs', 'm_ps_legacy'],
    s2Trophies: ['g_ps2_mgs23', 'm_ps_legacy'],
  },
  {
    id: 'pack-lakeside',
    name: 'Lakeside Fog & Static',
    subtitle: 'Atmospheric Horror',
    eraTag: '32-Bit',
    frameId: 'gs-lakeside',
    bgId: 'bg-lakeside',
    bannerId: 'ban-lakeside',
    miniBgId: 'mini-lakeside',
    themeId: 'lakeside-ash',
    accent: '#b5653d',
    titleId: 't-fogwalker',
    titleLabel: 'Fog Walker',
    palette: ['#403c38', '#9c5430', '#1f201e'],
    s1Label: 'Play a foggy survival horror classic',
    s2Label: 'Play 3 survival horror series',
    s1Trophies: ['g_ps1_sh', 'm_nightmare_fuel'],
    s2Trophies: ['g_ps2_sh23', 'm_nightmare_fuel'],
  },
  {
    id: 'pack-nocturne',
    name: 'Nocturne Cathedral',
    subtitle: 'Gothic Action RPG',
    eraTag: '32-Bit',
    frameId: 'gs-nocturne',
    bgId: 'bg-nocturne',
    bannerId: 'ban-nocturne',
    miniBgId: 'mini-nocturne',
    themeId: 'nocturne',
    accent: '#c9b896',
    titleId: 't-nightwatch',
    titleLabel: 'Night Watch',
    palette: ['#2c2730', '#621c2c', '#c9b896'],
    s1Label: 'Play a gothic castle action classic',
    s2Label: 'Play 15+ unlocked achievements',
    s1Trophies: ['g_nes_castlevania', 'g_ps1_sotn'],
    s2Trophies: ['g_ps1_sotn', 'g_snes_scv4'],
  },
  {
    id: 'pack-midnight',
    name: "Midnight District '92",
    subtitle: 'Side-Scroll Brawler',
    eraTag: '16-Bit',
    frameId: 'gs-midnight',
    bgId: 'bg-midnight',
    bannerId: 'ban-midnight',
    miniBgId: 'mini-midnight',
    themeId: 'midnight-navy',
    accent: '#cfa348',
    titleId: 't-brawler',
    titleLabel: 'Street Brawler',
    palette: ['#26292f', '#cfa348', '#171a23'],
    s1Label: 'Play a classic street brawler',
    s2Label: '3 brawler series or 5 16-bit titles',
    s1Trophies: ['g_sega_sor1', 'g_sega_sor2', 'm_brawler_bro'],
    s2Trophies: ['m_brawler_bro', 'm_blast_processor'],
  },
  {
    id: 'pack-lacquer',
    name: '8-Bit Lacquer & Brass',
    subtitle: 'Vintage Console Tribute',
    eraTag: '8-Bit',
    frameId: 'gs-lacquer',
    bgId: 'bg-lacquer',
    bannerId: 'ban-lacquer',
    miniBgId: 'mini-lacquer',
    themeId: 'lacquer-red',
    accent: '#cfa046',
    titleId: 't-classic8',
    titleLabel: '8-Bit Classic',
    palette: ['#6c1e2c', '#daceb6', '#cfa046'],
    s1Label: 'Play an 8-bit platforming icon',
    s2Label: 'Score 50K+ or play 3 consoles',
    s1Trophies: ['g_nes_smb1', 'g_nes_smb3', 'm_era_80s'],
    s2Trophies: ['sk_mario_50k', 'm_nintendo_trifecta'],
  },
  {
    id: 'pack-gilded',
    name: 'Gilded Cartridge',
    subtitle: 'Adventure Heritage',
    eraTag: '16-Bit',
    frameId: 'gs-gilded',
    bgId: 'bg-gilded',
    bannerId: 'ban-gilded',
    miniBgId: 'mini-gilded',
    themeId: 'canopy-green',
    accent: '#d4ae4c',
    titleId: 't-relic',
    titleLabel: 'Relic Seeker',
    palette: ['#c49c48', '#2a845c', '#15211a'],
    s1Label: 'Play a top-down adventure classic',
    s2Label: '5 iconic 1990s classics played',
    s1Trophies: ['g_nes_zelda', 'g_snes_alttp', 'm_era_90s'],
    s2Trophies: ['m_era_90s', 'm_nintendo_trifecta'],
  },
  {
    id: 'pack-stonefuse',
    name: 'Stone Fuse Arena',
    subtitle: 'Party Arena Tribute',
    eraTag: '8-Bit',
    frameId: 'gs-stonefuse',
    bgId: 'bg-stonefuse',
    bannerId: 'ban-stonefuse',
    miniBgId: 'mini-stonefuse',
    themeId: 'arena-slate',
    accent: '#e8892c',
    titleId: 't-fuselit',
    titleLabel: 'Fuse Lit',
    palette: ['#3a3e46', '#e8892c', '#1d1f23'],
    s1Label: 'Play a maze arena or 2P co-op room',
    s2Label: 'Active 2P co-op or 10 netplay rooms',
    s1Trophies: ['g_nes_bomberman', 'sk_couch_duo'],
    s2Trophies: ['sk_couch_duo', 'coop_regular'],
  },
  {
    id: 'pack-clockwork',
    name: 'Clockwork Astral',
    subtitle: 'Classic JRPG Tribute',
    eraTag: '16-Bit',
    frameId: 'gs-clockwork',
    bgId: 'bg-clockwork',
    bannerId: 'ban-clockwork',
    miniBgId: 'mini-clockwork',
    themeId: 'astral-indigo',
    accent: '#4ca68a',
    titleId: 't-timekeeper',
    titleLabel: 'Time Keeper',
    palette: ['#223660', '#c49c4e', '#4ca68a'],
    s1Label: 'Play a classic turn-based RPG',
    s2Label: 'Play 4+ classic JRPG franchises',
    s1Trophies: ['g_snes_chrono', 'g_ps1_ff7', 'm_jrpg_odyssey'],
    s2Trophies: ['m_jrpg_odyssey'],
  },
  {
    id: 'pack-manor',
    name: 'Manor Walnut & Ink',
    subtitle: 'Classic Mansion Horror',
    eraTag: '32-Bit',
    frameId: 'gs-manor',
    bgId: 'bg-manor',
    bannerId: 'ban-manor',
    miniBgId: 'mini-manor',
    themeId: 'walnut-manor',
    accent: '#c4954a',
    titleId: 't-archivist',
    titleLabel: 'Manor Archivist',
    palette: ['#4c2f21', '#ba9048', '#3fa362'],
    s1Label: 'Play after midnight or horror game',
    s2Label: '3 survival horror series or 20 ach.',
    s1Trophies: ['g_ps1_re', 'g_ps2_re4', 'sec_midnight'],
    s2Trophies: ['m_nightmare_fuel'],
  },
];

export const PROFILE_FRAMES: CosmeticDef[] = [
  // Starter & existing free frames (100% preserved)
  { id: 'none',            label: 'Clean Border',         group: 'starter', reqLabel: 'Starter' },
  { id: 'neon-pulse',      label: 'Neon Signal Pulse',    group: 'starter', reqLabel: 'Starter' },
  { id: 'crt-scan',        label: 'Retro CRT Monitor',    group: 'starter', reqLabel: 'Starter' },
  { id: 'starlight-orbit', label: 'Brass Astrolabe',      group: 'starter', reqLabel: 'Starter' },
  { id: 'pixel-cartridge', label: 'Cartridge Shell',      group: 'starter', reqLabel: 'Starter' },
  { id: 'custom-gen',      label: 'Outline Generator',    group: 'starter', reqLabel: 'Starter' },
  // 12 New Special Hardware/Pixel Frames
  { id: 'gs-armored',      label: 'Armored Hull',         group: 'special', packId: 'pack-armored',   reqLabel: 'Play an arcade run-and-gun' },
  { id: 'gs-dotmatrix',    label: 'Dot-Matrix Shell',     group: 'special', packId: 'pack-dotmatrix', reqLabel: 'Play a falling-block puzzle' },
  { id: 'gs-outpost',      label: 'Outpost Gunmetal',     group: 'special', packId: 'pack-outpost',   reqLabel: 'Play a retro commando shooter' },
  { id: 'gs-radio',        label: 'Radio Bezel',          group: 'special', packId: 'pack-radio',     reqLabel: 'Play a 32-bit stealth classic' },
  { id: 'gs-lakeside',     label: 'Weathered Iron Dial',  group: 'special', packId: 'pack-lakeside',  reqLabel: 'Play a foggy horror classic' },
  { id: 'gs-nocturne',     label: 'Gothic Iron & Velvet', group: 'special', packId: 'pack-nocturne',  reqLabel: 'Play a gothic castle classic' },
  { id: 'gs-midnight',     label: '16-Bit Ridge Bezel',   group: 'special', packId: 'pack-midnight',  reqLabel: 'Play a street brawler classic' },
  { id: 'gs-lacquer',      label: 'Burgundy Lacquer',     group: 'special', packId: 'pack-lacquer',   reqLabel: 'Play an 8-bit platformer' },
  { id: 'gs-gilded',       label: 'Antique Gold Cart',    group: 'special', packId: 'pack-gilded',    reqLabel: 'Play a top-down adventure' },
  { id: 'gs-stonefuse',    label: 'Masonry & Wick',       group: 'special', packId: 'pack-stonefuse', reqLabel: 'Play an arena maze or 2P room' },
  { id: 'gs-clockwork',    label: 'Dialog & Brass Gears', group: 'special', packId: 'pack-clockwork', reqLabel: 'Play a classic turn-based RPG' },
  { id: 'gs-manor',        label: 'Carved Walnut & ECG',  group: 'special', packId: 'pack-manor',     reqLabel: 'Play after midnight or horror' },
  // New General Play-to-Unlock Frames
  { id: 'corner-ticks',    label: 'Viewfinder HUD',       group: 'general', reqLabel: 'Save a screenshot or clip' },
  { id: 'double-metal',    label: 'Brushed Titanium',     group: 'general', reqLabel: 'Play 3+ consoles' },
  { id: 'arcade-marquee',  label: 'Cabinet Marquee',      group: 'general', reqLabel: 'High score 20K+ (puzzle/action)' },
  { id: 'cassette-deck',   label: 'Hi-Fi Tape & VU',      group: 'general', reqLabel: 'Play a 60m session' },
  { id: 'frost-glass',     label: 'Window Frost',         group: 'general', reqLabel: 'Play between midnight & 4 AM' },
  { id: 'stained-glass',   label: 'Leaded Glass',         group: 'general', reqLabel: 'Unlock 25+ achievements' },
  { id: 'vinyl-gold',      label: 'Gold Record',          group: 'general', reqLabel: 'Reach Level 15' },
  // Existing Supporter frames (100% preserved & also earnable via play!)
  { id: 'ember-halo',      label: 'Forged Iron & Coals',  group: 'legacy-supporter', reqLabel: '1-credit run or Supporter' },
  { id: 'holo-prism',      label: 'Dichroic Bevel',       group: 'legacy-supporter', reqLabel: 'Speedrun PB or Supporter' },
  { id: 'gold-crown',      label: 'Champion Laurel',      group: 'legacy-supporter', reqLabel: 'Tournament / Lv 20 or Supporter' },
  { id: 'sakura-ring',     label: 'Lacquer & Branch',     group: 'legacy-supporter', reqLabel: 'Reach Level 12 or Supporter' },
  { id: 'sakura-bloom',    label: '8-Bit Blossom',        group: 'legacy-supporter', reqLabel: '5+ JP classics or Supporter' },
  { id: 'cyber-circuit',   label: 'PCB Copper Traces',    group: 'legacy-supporter', reqLabel: 'Play 5+ consoles or Supporter' },
  { id: 'pixel-fire',      label: '16-Bit Brazier',       group: 'legacy-supporter', reqLabel: '15+ achievements or Supporter' },
  { id: 'electric-arc',    label: 'Tesla Nodes',          group: 'legacy-supporter', reqLabel: '10+ netplay rooms or Supporter' },
];

export const PROFILE_BGS: CosmeticDef[] = [
  // Existing free backgrounds (100% preserved)
  { id: 'none',          label: 'Solid Dark',            group: 'starter', reqLabel: 'Starter', swatch: '#141312' },
  { id: 'arcade-grid',   label: 'Retro Arcade Grid',     group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#2a1e16,#121110)' },
  { id: 'starfield',     label: 'Observatory Sky',       group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#19223c,#070912)' },
  { id: 'ember-drift',   label: 'Forge Ash Drift',       group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#421f13,#100d0c)' },
  { id: 'warm-dusk',     label: 'Sunset Rooftop',        group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#47281b,#141110)' },
  { id: 'arcade-bokeh',  label: 'Late Arcade',           group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#352018,#141a26)' },
  // 12 New Special Set WebP Backgrounds
  { id: 'bg-armored',    label: 'Desert Dusk & Bridge',  group: 'special', packId: 'pack-armored',   reqLabel: 'Complete Desert Tank Corps', swatch: 'linear-gradient(135deg,#4d3622,#1a140f)' },
  { id: 'bg-dotmatrix',  label: 'Monochrome Skyline',    group: 'special', packId: 'pack-dotmatrix', reqLabel: 'Complete Pocket Dot-Matrix', swatch: 'linear-gradient(135deg,#283024,#0d0f0e)' },
  { id: 'bg-outpost',    label: 'Misty Cliff Waterfall', group: 'special', packId: 'pack-outpost',   reqLabel: 'Complete Jungle Outpost', swatch: 'linear-gradient(135deg,#183026,#0c1210)' },
  { id: 'bg-radio',      label: 'Arctic Hangar Snow',    group: 'special', packId: 'pack-radio',     reqLabel: 'Complete Tactical Radio', swatch: 'linear-gradient(135deg,#162f33,#091114)' },
  { id: 'bg-lakeside',   label: 'Misty Lakeside Road',   group: 'special', packId: 'pack-lakeside',  reqLabel: 'Complete Lakeside Fog', swatch: 'linear-gradient(135deg,#2f3233,#131415)' },
  { id: 'bg-nocturne',   label: 'Harvest Moon Spires',   group: 'special', packId: 'pack-nocturne',  reqLabel: 'Complete Nocturne Cathedral', swatch: 'linear-gradient(135deg,#2f1b33,#0d0a11)' },
  { id: 'bg-midnight',   label: 'Midnight Tenements',    group: 'special', packId: 'pack-midnight',  reqLabel: 'Complete Midnight District', swatch: 'linear-gradient(135deg,#1d2438,#0c0d12)' },
  { id: 'bg-lacquer',    label: 'Twilight Fortress',     group: 'special', packId: 'pack-lacquer',   reqLabel: 'Complete 8-Bit Lacquer', swatch: 'linear-gradient(135deg,#381c22,#120e12)' },
  { id: 'bg-gilded',     label: 'Sunlit Ancient Woods',  group: 'special', packId: 'pack-gilded',    reqLabel: 'Complete Gilded Cartridge', swatch: 'linear-gradient(135deg,#1c3626,#0a120e)' },
  { id: 'bg-stonefuse',  label: 'Torchlit Stone Court',  group: 'special', packId: 'pack-stonefuse', reqLabel: 'Complete Stone Fuse Arena', swatch: 'linear-gradient(135deg,#322620,#0f1013)' },
  { id: 'bg-clockwork',  label: 'Astral Ridge Mist',     group: 'special', packId: 'pack-clockwork', reqLabel: 'Complete Clockwork Astral', swatch: 'linear-gradient(135deg,#152a45,#0a121c)' },
  { id: 'bg-manor',      label: 'Rainy Manor Hearth',    group: 'special', packId: 'pack-manor',     reqLabel: 'Complete Manor Walnut', swatch: 'linear-gradient(135deg,#362218,#0d0a08)' },
  // General Play-to-Unlock Backgrounds
  { id: 'night-rain',    label: 'Rainy Window',          group: 'general', reqLabel: 'Play between midnight & 4 AM', swatch: 'linear-gradient(135deg,#192b40,#0c1016)' },
  { id: 'forest-mist',   label: 'Pine Cabin Fog',        group: 'general', reqLabel: 'Play 5+ games', swatch: 'linear-gradient(135deg,#1b3328,#0a100e)' },
  { id: 'vinyl-lounge',  label: 'Analog Study',          group: 'general', reqLabel: 'Play a 60m session', swatch: 'linear-gradient(135deg,#362519,#100d0b)' },
  { id: 'wet-alley',     label: 'Wet Reflections',       group: 'general', reqLabel: 'Complete 1 netplay room', swatch: 'linear-gradient(135deg,#1e2530,#2a1c17)' },
  { id: 'graphite-crt',  label: 'Broadcast Wall',        group: 'general', reqLabel: 'Play with CRT scanlines', swatch: 'linear-gradient(135deg,#2b2c30,#111214)' },
  { id: 'winter-snow',   label: 'Midnight Snow',         group: 'general', reqLabel: 'Play 5+ games', swatch: 'linear-gradient(135deg,#1f2c3d,#0c1118)' },
  { id: 'autumn-dusk',   label: 'Autumn Courtyard',      group: 'general', reqLabel: 'Play 3+ consoles', swatch: 'linear-gradient(135deg,#3e231a,#161110)' },
  // Existing Supporter backgrounds (100% preserved & earnable!)
  { id: 'sakura-breeze', label: 'Sakura Eaves',          group: 'legacy-supporter', reqLabel: '15+ achievements or Supporter', swatch: 'linear-gradient(135deg,#452136,#14101a)' },
  { id: 'cyber-rain',    label: 'Neon Rain',             group: 'legacy-supporter', reqLabel: 'Supporter', swatch: 'linear-gradient(135deg,#132a3c,#241432)' },
  { id: 'aurora-waves',  label: 'Arctic Aurora',         group: 'legacy-supporter', reqLabel: '30+ achievements or Supporter', swatch: 'linear-gradient(135deg,#143a3a,#1b2442)' },
  { id: 'golden-vault',  label: 'Bronze Vault',          group: 'legacy-supporter', reqLabel: 'Tournament / Lv 20 or Supporter', swatch: 'linear-gradient(135deg,#3f3118,#12100d)' },
  { id: 'custom',        label: 'Custom Image / GIF',    group: 'custom', reqLabel: 'Supporter upload', swatch: '#2b2925' },
];

export const PROFILE_BANNERS: CosmeticDef[] = [
  // Legacy free animated banners (100% preserved)
  { id: 'classic',           label: 'Classic Carbon',        group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#24211e,#141311)' },
  { id: 'ember',             label: 'Signal Ember Sparks',   group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#472417,#141110)' },
  { id: 'midnight',          label: 'Midnight Starfield',    group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#182438,#0c1018)' },
  { id: 'cyber',             label: 'Synthwave Rain',        group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#132c3d,#241536)' },
  { id: 'emerald',           label: 'Arcade Matrix',         group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#143628,#0b1510)' },
  { id: 'crimson',           label: 'Crimson Plasma',        group: 'starter', reqLabel: 'Starter', swatch: 'linear-gradient(135deg,#3d171c,#140c0d)' },
  // 6 free wide header art banners
  { id: 'ban-night-rain',    label: 'Rainy Window',          group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#192b40,#0c1016)' },
  { id: 'ban-warm-dusk',     label: 'Sunset Rooftop',        group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#47281b,#141110)' },
  { id: 'ban-vinyl-lounge',  label: 'Analog Study',          group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#362519,#100d0b)' },
  { id: 'ban-sakura-breeze', label: 'Sakura Eaves',          group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#452136,#14101a)' },
  { id: 'ban-forest-mist',   label: 'Pine Cabin Fog',        group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#1b3328,#0a100e)' },
  { id: 'ban-arcade-bokeh',  label: 'Late Arcade',           group: 'general', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#352018,#141a26)' },
  // 12 Special Set wide header art banners (Stage 2 unlock)
  { id: 'ban-armored',       label: 'Desert Dusk Banner',    group: 'special', packId: 'pack-armored',   reqLabel: 'Complete Desert Tank Corps', swatch: 'linear-gradient(135deg,#4d3622,#1a140f)' },
  { id: 'ban-dotmatrix',     label: 'Dot-Matrix Banner',     group: 'special', packId: 'pack-dotmatrix', reqLabel: 'Complete Pocket Dot-Matrix', swatch: 'linear-gradient(135deg,#283024,#0d0f0e)' },
  { id: 'ban-outpost',       label: 'Waterfall Banner',      group: 'special', packId: 'pack-outpost',   reqLabel: 'Complete Jungle Outpost', swatch: 'linear-gradient(135deg,#183026,#0c1210)' },
  { id: 'ban-radio',         label: 'Arctic Hangar Banner',  group: 'special', packId: 'pack-radio',     reqLabel: 'Complete Tactical Radio', swatch: 'linear-gradient(135deg,#162f33,#091114)' },
  { id: 'ban-lakeside',      label: 'Lakeside Fog Banner',   group: 'special', packId: 'pack-lakeside',  reqLabel: 'Complete Lakeside Fog', swatch: 'linear-gradient(135deg,#2f3233,#131415)' },
  { id: 'ban-nocturne',      label: 'Harvest Spires Banner', group: 'special', packId: 'pack-nocturne',  reqLabel: 'Complete Nocturne Cathedral', swatch: 'linear-gradient(135deg,#2f1b33,#0d0a11)' },
  { id: 'ban-midnight',      label: 'Midnight Street Banner', group: 'special', packId: 'pack-midnight', reqLabel: 'Complete Midnight District', swatch: 'linear-gradient(135deg,#1d2438,#0c0d12)' },
  { id: 'ban-lacquer',       label: 'Lacquer Fortress Banner', group: 'special', packId: 'pack-lacquer',  reqLabel: 'Complete 8-Bit Lacquer', swatch: 'linear-gradient(135deg,#381c22,#120e12)' },
  { id: 'ban-gilded',        label: 'Ancient Woods Banner',  group: 'special', packId: 'pack-gilded',    reqLabel: 'Complete Gilded Cartridge', swatch: 'linear-gradient(135deg,#1c3626,#0a120e)' },
  { id: 'ban-stonefuse',     label: 'Stone Court Banner',    group: 'special', packId: 'pack-stonefuse', reqLabel: 'Complete Stone Fuse Arena', swatch: 'linear-gradient(135deg,#322620,#0f1013)' },
  { id: 'ban-clockwork',     label: 'Astral Ridge Banner',   group: 'special', packId: 'pack-clockwork', reqLabel: 'Complete Clockwork Astral', swatch: 'linear-gradient(135deg,#152a45,#0a121c)' },
  { id: 'ban-manor',         label: 'Manor Hearth Banner',   group: 'special', packId: 'pack-manor',     reqLabel: 'Complete Manor Walnut', swatch: 'linear-gradient(135deg,#362218,#0d0a08)' },
  // Legacy Supporter animated & custom upload (100% preserved)
  { id: 'sakura',            label: '8-Bit Sakura Fall',     group: 'legacy-supporter', reqLabel: 'Supporter', swatch: 'linear-gradient(135deg,#452136,#14101a)' },
  { id: 'aurora',            label: 'Liquid Aurora',         group: 'legacy-supporter', reqLabel: 'Supporter', swatch: 'linear-gradient(135deg,#143a3a,#1b2442)' },
  { id: 'gold',              label: 'Trophy Gold Glints',    group: 'legacy-supporter', reqLabel: 'Supporter', swatch: 'linear-gradient(135deg,#3f3118,#12100d)' },
  { id: 'holo-prism',        label: 'Holo Prism Shards',     group: 'legacy-supporter', reqLabel: 'Supporter', swatch: 'linear-gradient(135deg,#1d3645,#361c3d)' },
  { id: 'custom',            label: 'Custom Banner Image / GIF', group: 'custom', reqLabel: 'Supporter upload', swatch: '#2b2925' },
];

export const PROFILE_MINI_BGS: CosmeticDef[] = [
  { id: 'none',               label: 'Default Dark',          group: 'starter', reqLabel: 'Starter', swatch: '#181715' },
  { id: 'mini-night-rain',    label: 'Rainy Window',          group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#192b40,#0c1016)' },
  { id: 'mini-warm-dusk',     label: 'Sunset Rooftop',        group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#47281b,#141110)' },
  { id: 'mini-vinyl-lounge',  label: 'Analog Study',          group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#362519,#100d0b)' },
  { id: 'mini-sakura-breeze', label: 'Sakura Eaves',          group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#452136,#14101a)' },
  { id: 'mini-forest-mist',   label: 'Pine Cabin Fog',        group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#1b3328,#0a100e)' },
  { id: 'mini-arcade-bokeh',  label: 'Late Arcade',           group: 'starter', reqLabel: 'Free', swatch: 'linear-gradient(135deg,#352018,#141a26)' },
  // 12 Special Set Mini-Profile Backgrounds (Stage 2 unlock)
  { id: 'mini-armored',       label: 'Desert Dusk Card',      group: 'special', packId: 'pack-armored',   reqLabel: 'Complete Desert Tank Corps', swatch: 'linear-gradient(135deg,#4d3622,#1a140f)' },
  { id: 'mini-dotmatrix',     label: 'Dot-Matrix Card',       group: 'special', packId: 'pack-dotmatrix', reqLabel: 'Complete Pocket Dot-Matrix', swatch: 'linear-gradient(135deg,#283024,#0d0f0e)' },
  { id: 'mini-outpost',       label: 'Waterfall Card',        group: 'special', packId: 'pack-outpost',   reqLabel: 'Complete Jungle Outpost', swatch: 'linear-gradient(135deg,#183026,#0c1210)' },
  { id: 'mini-radio',         label: 'Arctic Hangar Card',    group: 'special', packId: 'pack-radio',     reqLabel: 'Complete Tactical Radio', swatch: 'linear-gradient(135deg,#162f33,#091114)' },
  { id: 'mini-lakeside',      label: 'Lakeside Fog Card',     group: 'special', packId: 'pack-lakeside',  reqLabel: 'Complete Lakeside Fog', swatch: 'linear-gradient(135deg,#2f3233,#131415)' },
  { id: 'mini-nocturne',      label: 'Harvest Spires Card',   group: 'special', packId: 'pack-nocturne',  reqLabel: 'Complete Nocturne Cathedral', swatch: 'linear-gradient(135deg,#2f1b33,#0d0a11)' },
  { id: 'mini-midnight',      label: 'Midnight Street Card',  group: 'special', packId: 'pack-midnight',  reqLabel: 'Complete Midnight District', swatch: 'linear-gradient(135deg,#1d2438,#0c0d12)' },
  { id: 'mini-lacquer',       label: 'Lacquer Fortress Card', group: 'special', packId: 'pack-lacquer',   reqLabel: 'Complete 8-Bit Lacquer', swatch: 'linear-gradient(135deg,#381c22,#120e12)' },
  { id: 'mini-gilded',        label: 'Ancient Woods Card',    group: 'special', packId: 'pack-gilded',    reqLabel: 'Complete Gilded Cartridge', swatch: 'linear-gradient(135deg,#1c3626,#0a120e)' },
  { id: 'mini-stonefuse',     label: 'Stone Court Card',      group: 'special', packId: 'pack-stonefuse', reqLabel: 'Complete Stone Fuse Arena', swatch: 'linear-gradient(135deg,#322620,#0f1013)' },
  { id: 'mini-clockwork',     label: 'Astral Ridge Card',     group: 'special', packId: 'pack-clockwork', reqLabel: 'Complete Clockwork Astral', swatch: 'linear-gradient(135deg,#152a45,#0a121c)' },
  { id: 'mini-manor',         label: 'Manor Hearth Card',     group: 'special', packId: 'pack-manor',     reqLabel: 'Complete Manor Walnut', swatch: 'linear-gradient(135deg,#362218,#0d0a08)' },
  { id: 'custom',             label: 'Custom Image / GIF',    group: 'custom',  reqLabel: 'Supporter upload', swatch: '#2b2925' },
];

export const PROFILE_THEMES: CosmeticDef[] = [
  { id: 'default',        label: 'mrtcade Charcoal',  group: 'starter', reqLabel: 'Starter', swatch: '#181715' },
  { id: 'console-gray',   label: 'Console Gray',      group: 'starter', reqLabel: 'Starter', swatch: '#28282d' },
  { id: 'midnight-slate', label: 'Midnight Slate',    group: 'starter', reqLabel: 'Starter', swatch: '#182433' },
  { id: 'transparent',    label: 'Transparent Glass', group: 'general', reqLabel: '15+ achievements', swatch: 'rgba(18,20,24,0.45)' },
  { id: 'crimson',        label: 'Deep Crimson',      group: 'general', reqLabel: '10+ netplay rooms', swatch: '#2b1418' },
  { id: 'forest',         label: 'Forest Pine',       group: 'general', reqLabel: 'Play 3+ consoles', swatch: '#14241d' },
  { id: 'sepia',          label: 'Warm Sepia',        group: 'general', reqLabel: '60m marathon session', swatch: '#2a2117' },
  // 12 Special Themes
  { id: 'olive-steel',    label: 'Olive Steel',       group: 'special', packId: 'pack-armored',   reqLabel: 'Complete Desert Tank Corps', swatch: '#1e2219' },
  { id: 'dmg-olive',      label: 'Dot-Matrix Olive',  group: 'special', packId: 'pack-dotmatrix', reqLabel: 'Complete Pocket Dot-Matrix', swatch: '#1a1e19' },
  { id: 'outpost-pine',   label: 'Outpost Pine',      group: 'special', packId: 'pack-outpost',   reqLabel: 'Complete Jungle Outpost', swatch: '#141e19' },
  { id: 'radio-slate',    label: 'Radio Slate',       group: 'special', packId: 'pack-radio',     reqLabel: 'Complete Tactical Radio', swatch: '#111c1d' },
  { id: 'lakeside-ash',   label: 'Lakeside Ash',      group: 'special', packId: 'pack-lakeside',  reqLabel: 'Complete Lakeside Fog', swatch: '#1f201e' },
  { id: 'nocturne',       label: 'Nocturne Plum',     group: 'special', packId: 'pack-nocturne',  reqLabel: 'Complete Nocturne Cathedral', swatch: '#1f141b' },
  { id: 'midnight-navy',  label: 'District Navy',     group: 'special', packId: 'pack-midnight',  reqLabel: 'Complete Midnight District', swatch: '#171a23' },
  { id: 'lacquer-red',    label: 'Burgundy Lacquer',  group: 'special', packId: 'pack-lacquer',   reqLabel: 'Complete 8-Bit Lacquer', swatch: '#231619' },
  { id: 'canopy-green',   label: 'Canopy Green',      group: 'special', packId: 'pack-gilded',    reqLabel: 'Complete Gilded Cartridge', swatch: '#15211a' },
  { id: 'arena-slate',    label: 'Arena Slate',       group: 'special', packId: 'pack-stonefuse', reqLabel: 'Complete Stone Fuse Arena', swatch: '#1d1f23' },
  { id: 'astral-indigo',  label: 'Astral Indigo',     group: 'special', packId: 'pack-clockwork', reqLabel: 'Complete Clockwork Astral', swatch: '#151f34' },
  { id: 'walnut-manor',   label: 'Manor Walnut',      group: 'special', packId: 'pack-manor',     reqLabel: 'Complete Manor Walnut', swatch: '#221915' },
];

export const PROFILE_TITLES: CosmeticDef[] = [
  ...SPECIAL_PROFILE_PACKS.map((p) => ({
    id: p.titleId,
    label: p.titleLabel,
    group: 'special' as const,
    packId: p.id,
    reqLabel: p.s1Label,
  })),
  { id: 't-1cc',         label: '1CC',          group: 'general', reqLabel: '1-credit spirit run' },
  { id: 't-speedrunner', label: 'Speedrunner',  group: 'general', reqLabel: 'Set a Speedrun PB' },
  { id: 't-host',        label: 'Netplay Host', group: 'general', reqLabel: 'Complete 10+ netplay rooms' },
  { id: 't-collector',   label: 'Collector',    group: 'general', reqLabel: 'Play 3+ consoles' },
  { id: 't-champion',    label: 'Champion',     group: 'general', reqLabel: 'Host a tournament or Lv 20' },
  { id: 't-crt',         label: 'CRT Purist',   group: 'general', reqLabel: 'Play with CRT scanlines' },
  { id: 't-nightowl',    label: 'Night Owl',    group: 'general', reqLabel: 'Play between midnight & 4 AM' },
];

export const LEGACY_BANNER_THEMES = new Set([
  'classic', 'ember', 'midnight', 'cyber', 'emerald', 'crimson',
  'gold', 'aurora', 'sakura', 'holo-prism', 'custom',
]);

export const SUPPORTER_ONLY_BANNERS = new Set(['gold', 'aurora', 'sakura', 'holo-prism', 'custom']);

export const ALLOWED_NAMED_ACCENTS = new Set([
  'default', 'orange', 'cyan', 'purple', 'emerald', 'gold', 'crimson', 'pink',
]);

export function sanitizeProfileAccent(raw: unknown): string {
  const s = String(raw || 'default').trim().toLowerCase();
  if (ALLOWED_NAMED_ACCENTS.has(s)) return s;
  if (/^#[0-9a-f]{6}$/i.test(s)) return s;
  return 'default';
}

export function isUserSupporter(user: any): boolean {
  if (!user) return false;
  const role = String(user.role || 'member').toLowerCase();
  if (role === 'admin' || role === 'vip' || role === 'moderator') return true;
  if (user.isSupporter) return true;
  if (Array.isArray(user.manualTrophies) && user.manualTrophies.includes('supporter')) return true;
  if (Array.isArray(user.customBadges) && user.customBadges.some((b: any) => /supporter|vip|founder|sponsor|donor/i.test(String(b?.label || '')))) return true;
  return false;
}

export function computeUnlockedCosmetics(user: any, trophyResult: any): UnlockedCosmetics {
  const supporter = isUserSupporter(user);
  const trList: any[] = Array.isArray(trophyResult?.trophies) ? trophyResult.trophies : [];
  const unlockedIds = new Set<string>(trList.filter((t) => t && t.unlocked).map((t) => String(t.id)));
  const statsRaw = trophyResult?.stats || {};
  const trophies = Number(trophyResult?.unlockedCount ?? unlockedIds.size) || 0;
  const rooms = Number(statsRaw.roomsPlayed || 0);
  const consoles = Number(statsRaw.consolesPlayed || 0);
  const friends = Number(statsRaw.friendCount || 0);
  const threads = Number(statsRaw.forumThreads || 0);
  const xp = trophies * 120 + rooms * 35 + friends * 25 + threads * 40 + (supporter ? 250 : 0);
  const level = 1 + Math.floor(xp / 250);
  const highScores: any[] = Array.isArray(user?.highScores) ? user.highScores : [];
  const bestScore = highScores.reduce((m, h) => Math.max(m, Number(h?.score) || 0), 0);
  const hasAny = (ids: string[]) => ids.some((id) => unlockedIds.has(id));

  const packsStage1: string[] = [];
  const packsStage2: string[] = [];
  for (const pk of SPECIAL_PROFILE_PACKS) {
    const s1 = supporter || hasAny(pk.s1Trophies);
    const s2 = supporter
      || hasAny(pk.s2Trophies)
      || (pk.s2MinScore ? bestScore >= pk.s2MinScore : false)
      || (pk.id === 'pack-nocturne' && trophies >= 15)
      || (pk.id === 'pack-manor' && trophies >= 20);
    if (s1 || s2) packsStage1.push(pk.id);
    if (s2) packsStage2.push(pk.id);
  }
  const s1Set = new Set(packsStage1);
  const s2Set = new Set(packsStage2);

  const frames = new Set<string>(['none', 'neon-pulse', 'crt-scan', 'starlight-orbit', 'pixel-cartridge', 'custom-gen']);
  const bgs = new Set<string>(['none', 'arcade-grid', 'starfield', 'ember-drift', 'warm-dusk', 'arcade-bokeh']);
  const banners = new Set<string>([
    'classic', 'ember', 'midnight', 'cyber', 'emerald', 'crimson',
    'ban-night-rain', 'ban-warm-dusk', 'ban-vinyl-lounge',
    'ban-sakura-breeze', 'ban-forest-mist', 'ban-arcade-bokeh',
  ]);
  const miniBgs = new Set<string>([
    'none', 'mini-night-rain', 'mini-warm-dusk', 'mini-vinyl-lounge',
    'mini-sakura-breeze', 'mini-forest-mist', 'mini-arcade-bokeh',
  ]);
  const themes = new Set<string>(['default', 'console-gray', 'midnight-slate']);
  const titles = new Set<string>();

  for (const pk of SPECIAL_PROFILE_PACKS) {
    if (s1Set.has(pk.id)) {
      frames.add(pk.frameId);
      titles.add(pk.titleId);
    }
    if (s2Set.has(pk.id)) {
      bgs.add(pk.bgId);
      banners.add(pk.bannerId);
      miniBgs.add(pk.miniBgId);
      themes.add(pk.themeId);
    }
  }

  // General frames
  if (supporter || unlockedIds.has('sec_screenshot') || unlockedIds.has('sec_clip')) frames.add('corner-ticks');
  if (supporter || consoles >= 3 || unlockedIds.has('multi_console')) frames.add('double-metal');
  if (supporter || unlockedIds.has('sk_tetris_25k') || unlockedIds.has('sk_contra_20k') || bestScore >= 20000) frames.add('arcade-marquee');
  if (supporter || unlockedIds.has('marathon')) frames.add('cassette-deck');
  if (supporter || unlockedIds.has('sec_midnight')) frames.add('frost-glass');
  if (supporter || trophies >= 25) frames.add('stained-glass');
  if (supporter || level >= 15 || trophies >= 40) frames.add('vinyl-gold');
  if (supporter || unlockedIds.has('sk_one_credit') || unlockedIds.has('sk_zero_save')) frames.add('ember-halo');
  if (supporter || unlockedIds.has('sk_pb_shattered') || unlockedIds.has('sk_gold_split')) frames.add('holo-prism');
  if (supporter || unlockedIds.has('sec_tourn_host') || level >= 20) frames.add('gold-crown');
  if (supporter || level >= 12) frames.add('sakura-ring');
  if (supporter || unlockedIds.has('sec_sakura') || trophies >= 15) frames.add('sakura-bloom');
  if (supporter || consoles >= 5 || unlockedIds.has('sec_time_warp')) frames.add('cyber-circuit');
  if (supporter || trophies >= 15 || highScores.length >= 3) frames.add('pixel-fire');
  if (supporter || rooms >= 10 || unlockedIds.has('coop_regular')) frames.add('electric-arc');

  // General backgrounds
  if (supporter || unlockedIds.has('sec_midnight')) bgs.add('night-rain');
  if (supporter || unlockedIds.has('sec_sunday') || trophies >= 5) bgs.add('forest-mist');
  if (supporter || unlockedIds.has('marathon')) bgs.add('vinyl-lounge');
  if (supporter || rooms >= 1 || unlockedIds.has('first_room')) bgs.add('wet-alley');
  if (supporter || unlockedIds.has('sec_crt_nostalgic')) bgs.add('graphite-crt');
  if (supporter || trophies >= 5 || unlockedIds.has('sk_winter_shovel')) bgs.add('winter-snow');
  if (supporter || consoles >= 3 || unlockedIds.has('multi_console')) bgs.add('autumn-dusk');
  if (supporter || unlockedIds.has('sec_sakura') || trophies >= 15) bgs.add('sakura-breeze');
  if (supporter || unlockedIds.has('sec_time_warp') || trophies >= 30) bgs.add('aurora-waves');
  if (supporter || unlockedIds.has('sec_tourn_host') || level >= 20) bgs.add('golden-vault');
  if (supporter) {
    bgs.add('cyber-rain');
    bgs.add('custom');
    for (const b of PROFILE_BANNERS) banners.add(b.id);
    miniBgs.add('custom');
  }

  // General themes
  if (supporter || trophies >= 15) themes.add('transparent');
  if (supporter || rooms >= 10 || unlockedIds.has('coop_regular')) themes.add('crimson');
  if (supporter || consoles >= 3 || unlockedIds.has('multi_console')) themes.add('forest');
  if (supporter || unlockedIds.has('marathon')) themes.add('sepia');

  // General titles
  if (supporter || unlockedIds.has('sk_one_credit')) titles.add('t-1cc');
  if (supporter || unlockedIds.has('sk_pb_shattered')) titles.add('t-speedrunner');
  if (supporter || rooms >= 10 || unlockedIds.has('coop_regular')) titles.add('t-host');
  if (supporter || consoles >= 3 || unlockedIds.has('multi_console')) titles.add('t-collector');
  if (supporter || unlockedIds.has('sec_tourn_host') || level >= 20) titles.add('t-champion');
  if (supporter || unlockedIds.has('sec_crt_nostalgic')) titles.add('t-crt');
  if (supporter || unlockedIds.has('sec_midnight')) titles.add('t-nightowl');

  return {
    isSupporter: supporter,
    packsStage1,
    packsStage2,
    frames: Array.from(frames),
    bgs: Array.from(bgs),
    banners: Array.from(banners),
    miniBgs: Array.from(miniBgs),
    themes: Array.from(themes),
    titles: Array.from(titles),
    stats: {
      trophies,
      level,
      consoles,
      rooms,
      highScores: highScores.length,
    },
  };
}
