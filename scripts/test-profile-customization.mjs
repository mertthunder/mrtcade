import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PROFILE_BGS,
  PROFILE_BANNERS,
  PROFILE_FRAMES,
  PROFILE_MINI_BGS,
  PROFILE_THEMES,
  PROFILE_TITLES,
  RASTER_BG_IDS,
  RASTER_BANNER_IDS,
  RASTER_FRAME_IDS,
  RASTER_MINI_BG_IDS,
  SPECIAL_PROFILE_PACKS,
  computeUnlockedCosmetics,
} from '../server/profile-catalog.mjs';
import { UserAuthStore, isValidHighScoreItem } from '../server/user-auth.mjs';
import { ProfileCommentsStore } from '../server/profile-comments-store.mjs';

const root = process.cwd();

// 1. Verify ZERO trademarked game titles / names in catalog labels, IDs, or requirements
const banned = [
  /metal\s*slug/i, /tetris/i, /\bcontra\b/i, /metal\s*gear/i, /silent\s*hill/i,
  /castlevania/i, /streets\s*of\s*rage/i, /super\s*mario/i, /\bzelda\b/i, /bomberman/i,
  /chrono\s*trigger/i, /final\s*fantasy/i, /resident\s*evil/i, /famicom/i, /hyrule/i,
  /toluca/i, /spencer/i, /shadow\s*moses/i, /foxhound/i, /galuga/i, /wood\s*oak/i,
  /sv-?001/i, /\bcodec\b/i, /nintendo/i, /sega/i, /sotn/i, /\bff7\b/i, /\bre4\b/i,
];
const allStrings = [];
for (const p of SPECIAL_PROFILE_PACKS) allStrings.push(p.id, p.name, p.subtitle, p.titleLabel, p.s1Label, p.s2Label);
for (const arr of [PROFILE_FRAMES, PROFILE_BGS, PROFILE_BANNERS, PROFILE_MINI_BGS, PROFILE_THEMES, PROFILE_TITLES]) {
  for (const it of arr) allStrings.push(it.id, it.label, it.reqLabel);
}
for (const s of allStrings) {
  for (const re of banned) {
    assert.ok(!re.test(s), `Trademarked term matched ${re} in "${s}"`);
  }
}

// 2. Verify all raster WebP assets exist on BOTH app public/ AND server/public/
for (const bid of RASTER_BG_IDS) {
  assert.ok(fs.existsSync(path.join(root, 'public', 'profile-art', 'bgs', `${bid}.webp`)), `Missing public BG ${bid}`);
  assert.ok(fs.existsSync(path.join(root, 'server', 'public', 'profile-art', 'bgs', `${bid}.webp`)), `Missing server BG ${bid}`);
}
for (const fid of RASTER_FRAME_IDS) {
  assert.ok(fs.existsSync(path.join(root, 'public', 'profile-art', 'frames', `${fid}.webp`)), `Missing public frame ${fid}`);
  assert.ok(fs.existsSync(path.join(root, 'server', 'public', 'profile-art', 'frames', `${fid}.webp`)), `Missing server frame ${fid}`);
}
assert.equal(RASTER_MINI_BG_IDS.size, 18, 'Expected 18 raster mini-profile backgrounds');
for (const mid of RASTER_MINI_BG_IDS) {
  assert.ok(fs.existsSync(path.join(root, 'public', 'profile-art', 'mini', `${mid}.webp`)), `Missing public mini-bg ${mid}`);
  assert.ok(fs.existsSync(path.join(root, 'server', 'public', 'profile-art', 'mini', `${mid}.webp`)), `Missing server mini-bg ${mid}`);
}
assert.equal(RASTER_BANNER_IDS.size, 18, 'Expected 18 raster profile header banners');
for (const bid of RASTER_BANNER_IDS) {
  assert.ok(fs.existsSync(path.join(root, 'public', 'profile-art', 'banners', `${bid}.webp`)), `Missing public banner ${bid}`);
  assert.ok(fs.existsSync(path.join(root, 'server', 'public', 'profile-art', 'banners', `${bid}.webp`)), `Missing server banner ${bid}`);
}

// 3. Verify Metal Slug % 10 high score validation
assert.equal(isValidHighScoreItem('Metal Slug X', 48210), true);
assert.equal(isValidHighScoreItem('Metal Slug X', 48200), true);
assert.equal(isValidHighScoreItem('Metal Slug X', 48215), false);
assert.equal(isValidHighScoreItem('Contra', 6000000), false);

// 4. Verify legacy backwards-compatibility, grandfathering, and 2-stage Play-to-Unlock enforcement
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mrt-prof-test-'));
try {
  const legacyUser = {
    id: 'u_legacy',
    email: 'legacy@example.com',
    username: 'legacyplayer',
    role: 'member',
    avatarDataUrl: '',
    bio: 'old bio',
    bannerTheme: 'sakura',
    profileBg: 'sakura-breeze',
    avatarFrame: 'gold-crown',
    avatarFrameGen: { style: 'orbit-stars', c1: '#ff6b2c', c2: '#22d3ee', speed: 1.2 },
    profileAccent: 'cyan',
    favoriteGame: { title: 'Contra', console: 'nes', note: 'classic' },
    highScores: [{ game: 'Metal Slug X', consoleType: 'ps1', score: 48210, updatedAt: 1000 }],
    createdAt: Date.now(),
  };
  fs.writeFileSync(path.join(tmpDir, 'users.json'), JSON.stringify([legacyUser]), 'utf8');
  const auth = new UserAuthStore(tmpDir);

  // Legacy fields load cleanly with safe additive defaults
  const pub0 = auth.publicUser(auth.findById('u_legacy'));
  assert.equal(pub0.avatarFrame, 'gold-crown');
  assert.equal(pub0.profileBg, 'sakura-breeze');
  assert.equal(pub0.bannerTheme, 'sakura');
  assert.equal(pub0.profileTheme, 'default');
  assert.equal(pub0.profileOpacity, 82);
  assert.equal(pub0.profileBgFit, 'cover');
  assert.equal(pub0.avatarRadius, 'rounded');
  assert.equal(pub0.highScores[0].score, 48210);

  // Grandfathering: legacy user can update bio/status while keeping grandfathered cosmetics
  const updatedGrand = auth.updateProfile('u_legacy', {
    bio: 'updated bio',
    bannerTheme: 'sakura',
    profileBg: 'sakura-breeze',
    avatarFrame: 'gold-crown',
  }, { unlockedCount: 0, trophies: [], stats: {} });
  assert.equal(updatedGrand.bio, 'updated bio');
  assert.equal(updatedGrand.avatarFrame, 'gold-crown');
  assert.equal(updatedGrand.profileBg, 'sakura-breeze');

  // Locked new cosmetic rejected for fresh player
  assert.throws(() => auth.updateProfile('u_legacy', { avatarFrame: 'gs-radio' }, { unlockedCount: 1, trophies: [], stats: {} }), /locked/i);
  assert.throws(() => auth.updateProfile('u_legacy', { miniBg: 'mini-radio' }, { unlockedCount: 1, trophies: [], stats: {} }), /locked/i);
  assert.throws(() => auth.updateProfile('u_legacy', { bannerTheme: 'ban-radio' }, { unlockedCount: 1, trophies: [], stats: {} }), /locked/i);

  // Free mini-bg & free header banner allowed for everyone
  const uFreeMini = auth.updateProfile('u_legacy', { miniBg: 'mini-night-rain', bannerTheme: 'ban-night-rain' }, { unlockedCount: 0, trophies: [], stats: {} });
  assert.equal(uFreeMini.miniBg, 'mini-night-rain');
  assert.equal(uFreeMini.bannerTheme, 'ban-night-rain');
  // Restore grandfathered sakura banner before subsequent checks
  auth.updateProfile('u_legacy', { bannerTheme: 'classic' }, { unlockedCount: 0, trophies: [], stats: {} });

  // Stage 1 unlock: g_ps1_mgs unlocks gs-radio frame & t-signal title, NOT bg-radio
  const trS1 = { unlockedCount: 1, trophies: [{ id: 'g_ps1_mgs', unlocked: true }], stats: { roomsPlayed: 0, consolesPlayed: 1, friendCount: 0, forumThreads: 0 } };
  const uS1 = auth.updateProfile('u_legacy', { avatarFrame: 'gs-radio', profileTitle: 't-signal' }, trS1);
  assert.equal(uS1.avatarFrame, 'gs-radio');
  assert.equal(uS1.profileTitle, 't-signal');
  assert.throws(() => auth.updateProfile('u_legacy', { profileBg: 'bg-radio' }, trS1), /locked/i);
  assert.throws(() => auth.updateProfile('u_legacy', { miniBg: 'mini-radio' }, trS1), /locked/i);
  assert.throws(() => auth.updateProfile('u_legacy', { bannerTheme: 'ban-radio' }, trS1), /locked/i);

  // Stage 2 unlock: m_rungun_trio (or 25K+ arcade score) unlocks bg-armored, olive-steel, pack-armored
  const trS2 = { unlockedCount: 2, trophies: [{ id: 'g_arc_mslug', unlocked: true }, { id: 'm_rungun_trio', unlocked: true }], stats: { roomsPlayed: 0, consolesPlayed: 2, friendCount: 0, forumThreads: 0 } };
  const uS2 = auth.updateProfile('u_legacy', {
    specialPackId: 'pack-armored',
    profileBg: 'bg-armored',
    bannerTheme: 'ban-armored',
    miniBg: 'mini-armored',
    profileTheme: 'olive-steel',
    profileAccent: '#d99b26',
    profileOpacity: 66,
    profileBgBlur: 2,
    profileBgDim: 22,
    profileBgFit: 'framed',
    avatarRadius: 'sharp',
    commentsPolicy: 'friends',
  }, trS2);
  assert.equal(uS2.specialPackId, 'pack-armored');
  assert.equal(uS2.profileBg, 'bg-armored');
  assert.equal(uS2.bannerTheme, 'ban-armored');
  assert.equal(uS2.miniBg, 'mini-armored');
  assert.equal(uS2.profileTheme, 'olive-steel');
  assert.equal(uS2.profileAccent, '#d99b26');
  assert.equal(uS2.profileOpacity, 66);
  assert.equal(uS2.profileBgFit, 'framed');
  assert.equal(uS2.avatarRadius, 'sharp');
  assert.equal(uS2.commentsPolicy, 'friends');

  // Verify friends snapshot & public search return mini-profile card fields
  const friendUser = {
    id: 'u_friend',
    email: 'friend@example.com',
    username: 'friendplayer',
    role: 'member',
    avatarDataUrl: '',
    miniBg: 'mini-vinyl-lounge',
    avatarFrame: 'gold-crown',
    avatarRadius: 'circle',
    profileTitle: 't-signal',
    profileAccent: '#22d3ee',
    friends: ['u_legacy'],
    incomingFriends: [],
    outgoingFriends: [],
    createdAt: Date.now(),
  };
  const legacyWithFriend = { ...auth.findById('u_legacy'), friends: ['u_friend'], incomingFriends: [], outgoingFriends: [] };
  fs.writeFileSync(path.join(tmpDir, 'users.json'), JSON.stringify([legacyWithFriend, friendUser]), 'utf8');
  const auth2 = new UserAuthStore(tmpDir);
  const snap = auth2.getFriendsSnapshot('u_legacy');
  assert.equal(snap.friends.length, 1);
  assert.equal(snap.friends[0].miniBg, 'mini-vinyl-lounge');
  assert.equal(snap.friends[0].avatarFrame, 'gold-crown');
  assert.equal(snap.friends[0].avatarRadius, 'circle');
  assert.equal(snap.friends[0].profileTitle, 't-signal');
  assert.equal(snap.friends[0].profileAccent, '#22d3ee');
  const searchHits = auth2.searchPublicUsers('friendplayer');
  assert.equal(searchHits[0].miniBg, 'mini-vinyl-lounge');
  assert.equal(searchHits[0].avatarFrame, 'gold-crown');

  // Supporter has all unlocked including all miniBgs & header banners
  const suppUnl = computeUnlockedCosmetics({ role: 'admin', highScores: [] }, { unlockedCount: 0, trophies: [], stats: {} });
  assert.equal(suppUnl.isSupporter, true);
  assert.equal(suppUnl.packsStage2.length, 12);
  assert.equal(suppUnl.miniBgs.length, PROFILE_MINI_BGS.length);
  assert.equal(suppUnl.banners.length, PROFILE_BANNERS.length);

  // 5. ProfileCommentsStore CRUD & sanitization
  const cs = new ProfileCommentsStore(tmpDir);
  const c1 = cs.addComment({ profileUserId: 'u_legacy', authorId: 'u_a', authorName: 'kerem', text: '  +rep\n\t<b>gg</b>  ' });
  assert.equal(c1.text, '+rep <b>gg</b>');
  assert.equal(cs.listForProfile('u_legacy').length, 1);
  assert.equal(cs.deleteComment('u_legacy', c1.id, 'u_other', false).ok, false);
  assert.equal(cs.deleteComment('u_legacy', c1.id, 'u_legacy', false).ok, true);
  assert.equal(cs.listForProfile('u_legacy').length, 0);
  // Grandfathered supporter banner ('custom') stays valid for existing user even if not supporter
  const gfUser = { id: 'u_gf', email: 'gf@example.com', username: 'gf', role: 'member', bannerTheme: 'custom', customBannerUrl: 'https://example.com/b.png', createdAt: Date.now() };
  fs.writeFileSync(path.join(tmpDir, 'users.json'), JSON.stringify([gfUser]), 'utf8');
  const authGf = new UserAuthStore(tmpDir);
  const gfSaved = authGf.updateProfile('u_gf', { bannerTheme: 'custom', bio: 'kept custom banner' }, { unlockedCount: 0, trophies: [], stats: {} });
  assert.equal(gfSaved.bannerTheme, 'custom');
  assert.equal(gfSaved.bio, 'kept custom banner');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log('PASS: Profile Customizations v2 + Header Banners + Mini-Profile Backgrounds + Friends/Search Mini Fields (trademark-free, legacy-safe, grandfathered, 2-stage unlocks, %10 Metal Slug, comments store, all WebP assets verified)');
