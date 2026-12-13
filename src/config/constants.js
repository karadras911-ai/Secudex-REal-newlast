export const LOGO_ASSET_URL = '/assets/aistudio/SJmoFqjxktcBE2_s7xOueDeqy587oy99Ot1z7gbeKKnIrY2zsbBkL1zgb2IoWHCpMmqPzL6XRzkbhq-Kv8329mNh-1_1645ecf9.jpg';
export const LOGO_PRELUDE_AUDIO_URL = '/audio.mp3';
// Слот MP3-озвучки приветствия ИИ-помощника («Обратитесь ко мне»):
// положите готовый файл /assistant_greet.mp3 в корень проекта рядом с audio.mp3
// или загрузите его через 2D-панель «Озвучка» -> слот «Помощник».
export const ASSISTANT_GREET_AUDIO_URL = '/assistant_greet.mp3';
export const ASSISTANT_GREET_TEXT = 'Обратитесь ко мне';

export const CAMERA_LIMITS = {
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,
  minPolarAngle: 0.02,
  maxPolarAngle: Math.PI - 0.02,
  minDistance: 5.5,
  maxDistance: 32,
};

export const CUBE_SIZE = 4.35;
export const CUBE_HALF = CUBE_SIZE / 2;

export const FLAGSHIP_POS = { x: 0, y: 7.45, z: -1.3 };
export const FLAGSHIP_RADIUS = 2.55;

export const AGENT_SPECS = [
  {
    pos: [-3.2, -1.35, 2.35],
    accent: 0xe2e8f0,
    secondary: 0x94a3b8,
    cowlColor: 0x161b24,
    ringColor: 0xdbeafe,
    wireColor: 0xf1f5f9,
    platePalette: [0xf1f5f9, 0x161b24, 0xdbeafe, 0x202736],
    label: 'АГЕНТ-01 // ПРАВА',
  },
  {
    pos: [0.0, -1.35, 2.95],
    accent: 0xd98245,
    secondary: 0x9e592d,
    cowlColor: 0x141110,
    ringColor: 0xb86835,
    wireColor: 0xc27038,
    platePalette: [0x9e5a33, 0x161211, 0x824727, 0x211b19],
    label: 'АГЕНТ-02 // РИСКИ',
  },
  {
    pos: [3.2, -1.35, 2.35],
    accent: 0x4285f4,
    secondary: 0x8b5cf6,
    cowlColor: 0x1a2652,
    ringColor: 0x6366f1,
    wireColor: 0x60a5fa,
    platePalette: [0x4285f4, 0x7c5cff, 0x38bdf8, 0x5b4ef0],
    label: 'АГЕНТ-03 // САНКЦИИ',
  },
];

export const FLAGSHIP_THEME = {
  accent: 0x7dd3fc,
  secondary: 0xf59e0b,
  contourColor: 0xfb923c,
  cowlColor: 0xcbd5e1,
  ringColor: 0xf59e0b,
  wireColor: 0xf59e0b,
  platePalette: [0xdbe4ef, 0xcbd5e1, 0xe2e8f0, 0xb8c4d4],
};

