// 쪽문 — 4남매와의 첫 만남 → 점심 메뉴 고르기
// 배경: 쪽문.png → 진앤키노.png · 인물: 차주일~차주사.png · (4명 단체 사진은 쓰지 않음)
// 음식 그림은 임시 (public/talk/gate/food-*.webp 를 바꾸면 적용)
const T = 'talk/'
const G = `${T}gate/`

const W = (s) => ({ wait: s })
const show = (who, o = {}) => ({ show: who, pose: 'base', ...o })
const hide = (who, o = {}) => ({ hide: who, ...o })
const move = (who, x, dur) => ({ move: who, x, dur })
const cam = (o) => ({ cam: o })
const sfx = (name) => ({ sfx: name })
const bg = (key, dur = 0.7) => ({ bg: key, dur })
const reveal = (who, dur) => ({ reveal: who, dur })

const SIBS = ['ju1', 'ju2', 'ju3', 'ju4']
// 마지막 한 명이 나타날 때까지 기다림 (앞의 셋은 동시에)
const showAll = (dur = 0.5) => SIBS.map((w, i) => show(w, { from: 'fade', dur, ...(i < SIBS.length - 1 ? { wait: false } : {}) }))
// 처음엔 넷이 함께 있는 모습(남매.png) → 대화가 시작되면 각자 이미지로
// 처음부터 다시 들어왔을 때 쓰는 무대 (메뉴 고르기에서 다시 시작)
// 진앤키노 간판 확대용: 간판이 화면 가운데에서 떨어진 거리의 반대 방향 (무대 px)
const JIN_SIGN = [-137, 394]
const ALLEY = [bg('alley', 0), cam({ zoom: 1, x: 0, dur: 0 })]

// 메뉴 선택지 (그림 카드)
const MENU = [
  { text: '쯔보', sub: '오렌지치킨', img: `${G}food-zzubo.webp`, goto: 'eat-zzubo' },
  { text: '도스마스', sub: '부리또', img: `${G}food-dosmas.webp`, goto: 'eat-dosmas' },
  { text: '면식당', sub: '라멘', img: `${G}food-noodle.webp`, goto: 'eat-noodle' },
  { text: '신전떡볶이', sub: '떡볶이', img: `${G}food-tteok.webp`, goto: 'eat-tteok' },
  { text: '진앤키노', sub: '???', img: `${G}food-jin.webp`, goto: 'eat-jin' },
]
// 밥을 먹었을 때 (점심 완료 화면)
// 밥을 먹었을 때: 점심 화면 → 추천해 준 남매 호감도 → 공통 마무리 화면
const lunch = (img, sub, desc, lines, who) => [
  { itemGet: { img, title: 'LUNCH TIME!', sub, desc, monologue: lines.map((text) => ({ text })), saved: '든든하게 점심을 먹었다!' } },
  { like: who },
  { complete: { sub: `쪽문 4남매를 만나 ${sub.split(' · ')[0]}에서 점심을 먹었다.`, items: ['id-siblings'] } },
]

// gave: 린튼공원에서 시유 선배에게 참치김밥을 줬는지
// → 줬으면 메뉴를 고르지 않고 선배가 추천한 신전떡볶이로 바로 감 (책갈피 획득)
// → 안 줬으면 신전떡볶이를 포함한 여러 가게 중에서 고름
export const gateScene = (gave = false) => ({
  place: '쪽문, 점심시간',
  typeSpeed: 35,
  gap: 0.3,
  calm: true,
  bgm: 'street',
  summary: {
    likes: { ju1: 1 },
    name: '쪽문',
    get: gave ? ['bookmark'] : undefined, // 건너뛰어도 신전떡볶이에서 책갈피를 주운 것으로
    story: '쪽문 골목에서 메뉴 하나 정하는 데도 진심인 4남매를 만나 맛집을 추천받고, 점심을 해결했다.',
    info: [
      '학교 쪽문 밖 골목에 밥집이 모여 있어요.',
      '도스마스(부리또) · 쯔보(오렌지치킨) · 면식당(라멘) · 몽심(디저트, 레몬 마들렌)',
      '진앤키노는 늘 "청소 중"…. 무엇을 파는 곳인지 아무도 몰라요.',
    ],
  },
  listSide: 'center', // 남매가 양옆에 있어서 정보 목록은 가운데 위
  solo: ['ju1', 'ju2', 'ju3', 'ju4'], // 말하는 한 명만: 치주일 · 치주이는 왼쪽, 치주삼 · 치주사는 오른쪽에서 들어옴
  main: ['ju1', 'ju2', 'ju3', 'ju4', 'shop'], // 4남매 대사는 기본 방향, 플레이어는 반전
  bgs: {
    gate: { src: `${G}bg-gate.webp` }, // 쪽문.jpg (처음 독백)
    alley: { src: `${G}bg-jin.webp` }, // 진앤키노(NEW).jpg (4남매가 서 있는 가게 앞)
    // 고른 가게 앞 (점심 먹을 때)
    zzubo: { src: `${G}bg-zzubo.webp` }, // 쯔보.jpg
    tteok: { src: `${G}bg-sinjeon.webp` }, // 신전 떡볶이.png
    dosmas: { src: `${G}bg-dosmas.webp` }, // 도스마스.jpg
    noodle: { src: `${G}bg-noodle.webp` }, // 면식당.png
  },
  startBg: 'gate',
  cast: {
    ju1: { name: '치주일', folder: `${G}ju1/`, fallback: `${G}ju1.webp`, x: -330, bottom: -440, w: 780, side: 'left' },
    ju2: { name: '치주이', folder: `${G}ju2/`, fallback: `${G}ju2.webp`, x: -330, bottom: -440, w: 780, side: 'left' },
    ju3: { name: '치주삼', folder: `${G}ju3/`, fallback: `${G}ju3.webp`, x: 330, bottom: -440, w: 780, side: 'right' },
    ju4: { name: '치주사', folder: `${G}ju4/`, fallback: `${G}ju4.webp`, x: 330, bottom: -440, w: 780, side: 'right' },
    shop: { name: '진앤키노', known: true, folder: `${G}shop/`, fallback: `${G}ju1.webp`, x: 0, bottom: -2000, w: 10 },
  },

  lines: [
    // ── SCENE 01. 쪽문 — 점심시간 ──
    {
      who: 'me',
      text: '아, 배고프다. 쪽문 가서 밥이나 먹어야겠다.',
      // 대화창 대신 쪽문으로 가는 이동 버튼
      choices: [{ text: '골목 안으로 이동하기 →', goto: 'alley' }],
    },

    // ── SCENE 02. 쪽문 — 4남매와의 첫 만남 ──
    {
      label: 'alley',
      who: 'ju3',
      text: '와, 오늘도 청소 중이네.',
      before: [{ boxOff: true }, sfx('steps'), bg('alley', 0.8), ...showAll(0.5), { boxOff: false }],
    },
    { who: 'ju2', text: '이번 주에만 세 번째야. 이제 좀 포기해.' },
    { who: 'ju3', text: '아니, 문은 맨날 열려 있는데 왜 장사를 안 하냐고.' },
    { who: 'ju4', text: '…배고파.' },
    {
      who: 'ju1',
      text: '알았어. 이제 진짜 가자.',
    },
    { who: 'ju3', text: '어, 조심하세요.', before: [cam({ zoom: 1.14, on: 'ju3', dur: 0.35 }), { shake: 'ju3' }] },
    { who: 'ju3', text: '혹시 저기 가시려고요?', after: [cam({ zoom: 1, x: 0, dur: 0.6 })] },
    { who: 'me', text: '아니요, 밥 먹으러 왔어요.' },
    { who: 'ju3', text: '다행이네요. 저긴 오늘도 청소 중이거든요.' },
    { who: 'ju2', text: '오늘만 그런 건 아니고요.' },
    { who: 'ju3', text: '대체 뭘 파는지 궁금하잖아. 문은 맨날 열려 있는데.' },
    { who: 'ju2', text: '그래서 국정원 비밀 사무실이라는 소문도 있어요. CIA 지부라는 얘기도 있고요.' },
    { who: 'me', text: 'CIA가 왜 여기 있어요?' },
    { who: 'ju3', text: '그러니까 안 들키죠.', after: [W(0.8)] },
    { who: 'ju1', text: '…그냥 밥 먹으러 가자.' },

    // ── SCENE 03. 네 명의 점심 메뉴 ──
    { who: 'ju1', text: '우리 다음 수업까지 40분 남았어. 빨리 정하자.', before: [sfx('ding')] },
    { who: 'ju3', text: '난 도스마스. 부리또면 들고 가면서도 먹을 수 있잖아.' },
    { who: 'ju2', text: '난 쯔보. 오렌지치킨 먹고 싶은데.' },
    {
      who: 'ju1',
      text: '시간 생각하면 면식당도 괜찮고. 난 거기 가고 싶어.',
      // 세 사람이 치주사를 바라봄
      after: [cam({ zoom: 1.1, on: 'ju4', dur: 0.6 }), W(0.5)],
    },
    { who: 'ju4', text: '…아무거나.' },
    { who: 'ju2', text: '주사야, 네가 그렇게 말하면 오늘도 못 정해.' },
    { who: 'ju4', text: '그럼 몽심. 레몬 마들렌.' },
    { who: 'ju1', text: '거긴 디저트잖아….', before: [cam({ zoom: 1, x: 0, dur: 0.5 })] },
    {
      who: 'ju2',
      text: '저희가 좀 시끄럽죠. 네 남매가 취향이 다 달라서 메뉴 하나 정하는 데 오래 걸려요.',
      // 치주이가 플레이어 쪽으로 살짝 다가옴
      before: [move('ju2', 50, 0.5)],
    },
    { who: 'me', text: '네 분이 남매세요?' },
    {
      who: 'ju2',
      text: '네. 저쪽부터 첫째 치주일, 저는 둘째 치주이, 셋째 치주삼, 막내 치주사예요.',
      after: [reveal('ju1', 0.9), reveal('ju2', 0.9), reveal('ju3', 0.9), reveal('ju4', 0.9), { reward: `${T}id-siblings.png`, label: '4남매 학생증 획득!' }],
    },
    { who: 'ju3', text: '아직 메뉴 못 정하셨으면 도스마스 가세요. 부리또 괜찮아요.', after: [{ list: { title: '쪽문 맛집', items: ['도스마스 · 부리또'] } }] },
    { who: 'ju2', text: '쯔보 오렌지치킨도 맛있어요. 좀 색다른 거 먹고 싶을 때 추천해요.', after: [{ list: { title: '쪽문 맛집', items: ['도스마스 · 부리또', '쯔보 · 오렌지치킨'] } }] },
    { who: 'ju1', text: '면 좋아하시면 면식당도 괜찮고요.', after: [{ list: { title: '쪽문 맛집', items: ['도스마스 · 부리또', '쯔보 · 오렌지치킨', '면식당 · 라멘'] } }] },
    { who: 'ju4', text: '…몽심 레몬 마들렌도요.', after: [{ list: { title: '쪽문 맛집', items: ['도스마스 · 부리또', '쯔보 · 오렌지치킨', '면식당 · 라멘', '몽심 · 레몬 마들렌 (디저트)'] } }] },
    { who: 'ju1', text: '야, 35분 남았어.', before: [{ list: null }, sfx('ding'), W(0.4)] },
    { who: 'ju3', text: '그럼 도스마스 가자니까.' },
    { who: 'ju4', text: '…몽심은?' },
    { who: 'ju1', text: '수업 끝나고 가자.' },
    {
      who: 'ju4',
      text: '응.',
      // 네 명이 골목 안쪽으로 (치주삼만 남아 뒤돌아봄)
      after: [
        sfx('steps'),
        hide('ju1', { to: 'right', dur: 0.8, wait: false }),
        hide('ju2', { to: 'right', dur: 0.9, wait: false }),
        hide('ju4', { to: 'right', dur: 1 }),
      ],
    },
    { who: 'ju3', text: '아, 그리고 진앤키노는 혹시 영업하는 거 보시면 알려주세요!', after: [hide('ju3', { to: 'right', dur: 0.7 })] },
    { who: 'me', text: '밥 먹으러 왔다가 이상한 가게 얘기만 잔뜩 들었네.', after: [W(0.5)] },
    {
      who: 'me',
      text: '…근데 진짜 뭐 하는 곳이지?',
      // 진앤키노 간판 잠깐 강조
      after: [cam({ zoom: 1.35, x: JIN_SIGN[0] * 0.35, y: JIN_SIGN[1] * 0.35, dur: 0.8 }), W(0.9), cam({ zoom: 1, x: 0, dur: 0.6 })],
    },

    // ── 점심 메뉴 고르기 ──
    {
      label: 'menu',
      checkpoint: 'menu', // 닫았다가 다시 오면 여기서부터
      setup: ALLEY,
      who: 'me',
      ...(gave
        ? {
            text: '아, 맞다. 시유 선배님이 신전떡볶이 맛있다고 하셨지. 거기 가야겠다!',
            choices: [{ text: '신전떡볶이로 가기 →', sub: '시유 선배님 추천', img: `${G}food-tteok.webp`, goto: 'eat-tteok' }],
          }
        : { text: '그래서 밥은 뭘 먹으면 좋을까?', choices: MENU }),
    },

    // 쯔보
    {
      label: 'eat-zzubo',
      who: 'me',
      text: '오렌지치킨 하나 주세요!',
      before: [{ boxOff: true }, sfx('steps'), bg('zzubo', 0.8), { boxOff: false }],
      after: [
        W(0.3),
        ...lunch(`${G}food-zzubo.webp`, '쯔보 · 오렌지치킨', '치주이가 추천한 쯔보의 오렌지치킨.', [
          '새콤달콤하니 맛있다.',
          '확실히 색다른 걸 먹고 싶을 때 딱이네.',
        ], 'ju2'),
      ],
    },
    // 도스마스
    {
      label: 'eat-dosmas',
      who: 'me',
      text: '부리또 하나 주세요!',
      before: [{ boxOff: true }, sfx('steps'), bg('dosmas', 0.8), { boxOff: false }],
      after: [
        W(0.3),
        ...lunch(`${G}food-dosmas.webp`, '도스마스 · 부리또', '치주삼이 추천한 도스마스의 부리또.', [
          '들고 다니면서 먹기 편하다.',
          '…4남매도 지금 이거 먹고 있겠지?',
        ], 'ju3'),
      ],
    },
    // 면식당
    {
      label: 'eat-noodle',
      who: 'me',
      text: '여기 라멘 하나 주세요!',
      before: [{ boxOff: true }, sfx('steps'), bg('noodle', 0.8), { boxOff: false }],
      after: [
        W(0.3),
        ...lunch(`${G}food-noodle.webp`, '면식당 · 라멘', '치주일이 추천한 면식당의 라멘.', [
          '국물이 진하다.',
          '금방 나와서 수업 전에 먹기 딱이네.',
        ], 'ju1'),
      ],
    },
    // 신전떡볶이: 먹고 나오는 길에 고양이 책갈피를 주움
    {
      label: 'eat-tteok',
      who: 'me',
      text: gave ? '여기가 선배님이 말한 신전떡볶이구나. 떡볶이 하나 주세요!' : '떡볶이 하나 주세요!',
      before: [{ boxOff: true }, sfx('steps'), bg('tteok', 0.8), { boxOff: false }],
      after: [
        W(0.3),
        {
          itemGet: {
            img: `${G}food-tteok.webp`,
            title: 'LUNCH TIME!',
            sub: '신전떡볶이 · 떡볶이',
            desc: gave ? '김시유가 추천해 준 신전떡볶이.' : '쪽문 근처 신전떡볶이.',
            monologue: (gave
              ? ['맵고 달고…. 선배님 말대로 진짜 맛있다.', '김밥 드리길 잘했네.']
              : ['맵고 달고…. 맛있다!', '다음에도 와야겠다.']
            ).map((text) => ({ text })),
            saved: '든든하게 점심을 먹었다!',
          },
        },
        sfx('steps'),
        W(0.6),
        sfx('pop'),
        {
          itemGet: {
            img: 'talk/bookmark.png',
            title: 'ITEM GET!',
            sub: '고양이 책갈피',
            desc: '가게를 나오는데 바닥에 뭔가 떨어져 있다.',
            monologue: [{ text: '삼색 고양이 무늬 책갈피네. 귀엽다.' }, { text: '누가 흘렸나…? 일단 챙겨 두자.' }],
            saved: '보관함에 고양이 책갈피를 넣었다!',
          },
        },
        { complete: { sub: '쪽문 4남매를 만나고, 신전떡볶이에서 점심을 먹다가 고양이 책갈피를 주웠다.', items: ['id-siblings', 'bookmark'], get: ['bookmark'] } },
      ],
    },
    // 진앤키노: 청소 중이라 쫓겨남 → 다시 고르기
    {
      label: 'eat-jin',
      who: 'me',
      text: '저기… 혹시 영업하세요?',
      before: [cam({ zoom: 1.3, x: JIN_SIGN[0] * 0.3, y: JIN_SIGN[1] * 0.3, dur: 0.7 })],
    },
    {
      who: 'shop',
      text: '지금 청소 중입니다! 나가 주세요!',
      after: [sfx('comic'), { shake: 'world' }, sfx('whoosh'), cam({ zoom: 1, x: 0, dur: 0.35 })],
    },
    { who: 'me', text: '…쫓겨났다.', after: [W(0.6)] },
    // 쫓겨난 뒤에는 진앤키노를 다시 고를 수 없음
    {
      label: 'menu2',
      checkpoint: 'menu2',
      setup: ALLEY,
      who: 'me',
      text: '문은 열려 있는데…. 다른 데 가야겠다.',
      choices: MENU.filter((m) => m.goto !== 'eat-jin'),
    },
  ],
})

export const GATE = gateScene(false)
