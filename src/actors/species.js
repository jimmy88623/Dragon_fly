/**
 * 六種原創龍。pal = 一般版，rare = 異色版。
 * shape 控制體型變形；feat 控制角、背脊、尾、耳等構造；stat 為戰鬥係數。
 */
const S = (o) => ({ girth: 1, neck: 1, head: 1, snout: 1, legs: 1, span: 1, chord: 1, tail: 1, eye: 1, ...o });

export const SPECIES = {
  ember: {
    name: '葉尾龍', nick: 'Ember', home: 'home', element: '炎', special: '炎葉旋舞', desc: '棲息於草原的好奇幼龍，尾端葉扇會隨心情發光。',
    shape: S({}), feat: { horn: 'antler', crest: 'leaf', tail: 'leaf', ear: 'fin' }, stat: { speed: 1, hp: 100, power: 14, rate: 0.32 }, shot: [2.4, 0.85, 0.18],
    pal: { back: 0x0f6f73, mid: 0x1fa08f, belly: 0xf0dcae, wing: 0xe2603c, wingTip: 0xffb347, horn: 0xe9c98a, leaf: 0xffc24a, glow: 0xffa030, eye: 0xffb21a, mark: 0x0b4f5c },
    rare: { back: 0x8a1f4a, mid: 0xe0567c, belly: 0xfff0e0, wing: 0x2aa6a0, wingTip: 0xc8ffe0, horn: 0xfff4d0, leaf: 0x7dffd8, glow: 0x40ffc8, eye: 0x59f0d0, mark: 0x6b1240 },
  },
  moss: {
    name: '幽森龍', home: 'pine', element: '森', special: '森息', desc: '背上長著菇苔的溫吞巨龍，張開寬翼時像一片會飛的林地。',
    shape: S({ girth: 1.14, neck: 0.88, head: 1.12, snout: 0.8, span: 0.98, chord: 1.4, tail: 0.85, legs: 0.94, eye: 1.12 }), feat: { horn: 'branch', crest: 'moss', tail: 'fin', ear: 'big' }, stat: { speed: 0.9, hp: 140, power: 15, rate: 0.36 }, shot: [0.7, 2.2, 0.5],
    pal: { back: 0x35502a, mid: 0x6d8f3c, belly: 0xe6dfae, wing: 0x8a5a34, wingTip: 0xc9d86a, horn: 0x6b4a30, leaf: 0xb6e05a, glow: 0x9cff5a, eye: 0xd6f05a, mark: 0x223a20 },
    rare: { back: 0x3a2c66, mid: 0x7a62b8, belly: 0xe8e0ff, wing: 0x2f7a8a, wingTip: 0xff9ad0, horn: 0x4a3a58, leaf: 0xff9ae0, glow: 0xff6ad8, eye: 0xffa6e6, mark: 0x251a4a },
  },
  plume: {
    name: '嵐翎龍', home: 'blossom', element: '雷', special: '奔雷', desc: '羽冠如雲、尾帶如絲。飛行時身後會留下細碎電光。',
    shape: S({ girth: 0.76, neck: 1.42, head: 0.86, snout: 1.12, span: 1.2, chord: 0.8, tail: 1.28, legs: 1.08 }), feat: { horn: 'sweep', crest: 'plume', tail: 'ribbon', ear: 'plume' }, stat: { speed: 1.18, hp: 85, power: 11, rate: 0.22 }, shot: [1.1, 1.3, 2.6],
    pal: { back: 0x3a5fa8, mid: 0x86b4e8, belly: 0xffffff, wing: 0xf08aa8, wingTip: 0xfff0f4, horn: 0xf4e2b8, leaf: 0xffa8c4, glow: 0x9fd8ff, eye: 0xff7aa8, mark: 0x2b4788 },
    rare: { back: 0xc47a12, mid: 0xf6c33c, belly: 0xfffbe8, wing: 0x7a3fc0, wingTip: 0xe8c0ff, horn: 0xffffff, leaf: 0xd89aff, glow: 0xd080ff, eye: 0xb45cff, mark: 0x9a5a08 },
  },
  frost: {
    name: '霜晶龍', home: 'frost', element: '霜', special: '永凍', desc: '背脊結滿冰晶，呼吸時會飄出細雪。安靜，但記得每一張臉。',
    shape: S({ girth: 0.96, neck: 1.12, head: 0.98, snout: 1.05, span: 1.06, chord: 1.02, tail: 1.1, legs: 1.06 }), feat: { horn: 'crystal', crest: 'crystal', tail: 'crystal', ear: 'fin' }, stat: { speed: 1.04, hp: 105, power: 14, rate: 0.32 }, shot: [0.5, 1.6, 2.4],
    pal: { back: 0x6d86b0, mid: 0xb8cfe6, belly: 0xffffff, wing: 0x4a78c8, wingTip: 0xbdf2ff, horn: 0xc8f4ff, leaf: 0xa6ecff, glow: 0x70e0ff, eye: 0x58d0ff, mark: 0x4c6596 },
    rare: { back: 0x232a44, mid: 0x46506e, belly: 0xd8c8e8, wing: 0xc0304a, wingTip: 0xffb0a0, horn: 0xff8a8a, leaf: 0xff7a86, glow: 0xff4a60, eye: 0xff5a5a, mark: 0x151a30 },
  },
  stone: {
    name: '岩鎧龍', home: 'mesa', element: '岩', special: '隕落', desc: '披著赤岩板甲的重量級龍。慢，但沒有什麼擋得住牠。',
    shape: S({ girth: 1.36, neck: 0.7, head: 1.3, snout: 0.74, span: 0.96, chord: 1.12, tail: 0.8, legs: 0.86, eye: 0.82 }), feat: { horn: 'ram', crest: 'plate', tail: 'club', ear: 'none' }, stat: { speed: 0.84, hp: 175, power: 24, rate: 0.5 }, shot: [2.6, 1.1, 0.3],
    pal: { back: 0x6e3423, mid: 0xb0603a, belly: 0xe8c490, wing: 0x5a3a4a, wingTip: 0xe89050, horn: 0x4a3a34, leaf: 0x8a7a70, glow: 0xff7a2a, eye: 0xffc040, mark: 0x45201a },
    rare: { back: 0x1d5a4a, mid: 0x3aa07a, belly: 0xf4ecc8, wing: 0x8a6a1a, wingTip: 0xffe07a, horn: 0xe0b83c, leaf: 0xf0c84a, glow: 0xffe050, eye: 0x9affc0, mark: 0x103c34 },
  },
  halo: {
    name: '曜環龍', home: null, element: '曜', special: '曜光', desc: '傳說與極光一同誕生的龍，背後懸著不會熄滅的光環。',
    shape: S({ girth: 0.98, neck: 1.2, head: 0.98, snout: 1, span: 1.24, chord: 1.1, tail: 1.18, legs: 1.1 }), feat: { horn: 'crown', crest: 'plume', tail: 'ring', ear: 'fin' }, stat: { speed: 1.14, hp: 150, power: 20, rate: 0.28 }, shot: [2.4, 2.0, 1.1],
    pal: { back: 0xe0cfa8, mid: 0xfbf4e2, belly: 0xffffff, wing: 0xe8b84a, wingTip: 0xfff4c8, horn: 0xf0b83a, leaf: 0xffdf80, glow: 0xffd860, eye: 0x4ab8ff, mark: 0xd0a850 },
    rare: { back: 0x1c1f52, mid: 0x3a3f96, belly: 0xcfd4ff, wing: 0x7a58d8, wingTip: 0x8affe8, horn: 0xb8c4ff, leaf: 0x8affe8, glow: 0x6affe0, eye: 0x8affe8, mark: 0x9aa8ff },
  },
};
export const ORDER = ['ember', 'moss', 'plume', 'frost', 'stone', 'halo'];
export const dragonKey = (id, rare) => id + (rare ? '*' : '');
