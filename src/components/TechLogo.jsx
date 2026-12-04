import {
  siOpenjdk,
  siPython,
  siTypescript,
  siJavascript,
  siDotnet,
  siCplusplus,
  siPhp,
  siHtml5,
  siReact,
  siFastapi,
  siPytorch,
  siMysql,
  siOpencv,
  siMeta,
  siQwen,
  siUnity,
  siFirebase,
  siSupabase,
  siSwift,
  siTensorflow,
  siBlender,
  siEspressif,
  siGooglegemini,
  siApple,
  siYolo,
  siVite,
  siTailwindcss,
} from 'simple-icons'
import { Trophy, Atom, Users, Sigma } from 'lucide-react'
import { siAws, siOpenaiMark, siWpilib, siAdvantagekit } from '../data/extraLogos.js'
import { chipDot, chipDotHex } from '../utils/chipColors.js'

// Tool logos for the tech chips, from Simple Icons (CC0). Drawn one color, in the
// chip's phoneme color, so a row of chips stays inside the /bp/ palette instead
// of turning into a wall of brand colors. Simple Icons has no C# mark
// (Microsoft asked for it to be removed), so C# uses the .NET mark, and DINOv2
// uses Meta's, who made it. AWS and OpenAI come from src/data/extraLogos.js.
// WPILib's and AdvantageKit's marks are in there too.
const LOGOS = {
  Java: siOpenjdk,
  Python: siPython,
  TypeScript: siTypescript,
  JavaScript: siJavascript,
  'C#': siDotnet,
  'C++': siCplusplus,
  PHP: siPhp,
  'HTML/CSS': siHtml5,
  React: siReact,
  FastAPI: siFastapi,
  PyTorch: siPytorch,
  MySQL: siMysql,
  OpenCV: siOpencv,
  DINOv2: siMeta,
  'Qwen-VL': siQwen,
  Unity: siUnity,
  Firebase: siFirebase,
  Supabase: siSupabase,
  Swift: siSwift,
  ARKit: siApple,
  TF: siTensorflow,
  Blender: siBlender,
  ESP32: siEspressif,
  Gemini: siGooglegemini,
  YOLO: siYolo,
  WPILib: siWpilib,
  AdvantageKit: siAdvantagekit,
  Vite: siVite,
  Tailwind: siTailwindcss,
  AWS: siAws,
  // Whisper and WhisperX run OpenAI's Whisper model; GPT-4o is OpenAI's.
  'GPT-4o': siOpenaiMark,
  Whisper: siOpenaiMark,
  WhisperX: siOpenaiMark,
}

// Tags that name an idea rather than a product get a plain line icon.
const GLYPHS = {
  'Physics sim': Atom,
  multiplayer: Users,
  KaTeX: Sigma,
}

// Placings ("1st @ PantherHacks") get a trophy instead of a brand mark.
const AWARD = /^[0-9]+(st|nd|rd|th) /i

// A tool without a logo keeps the plain phoneme dot.
export default function TechLogo({ label }) {
  const icon = LOGOS[label]
  const Glyph = !icon && (AWARD.test(label) ? Trophy : GLYPHS[label])
  if (Glyph) {
    return <Glyph className="w-3 h-3 shrink-0" color={chipDotHex(label)} strokeWidth={2.2} aria-hidden="true" />
  }
  if (!icon) {
    return <span className={`inline-block w-1.5 h-1.5 rounded-full ${chipDot(label)}`} />
  }
  return (
    <svg
      viewBox={icon.viewBox ?? '0 0 24 24'}
      className="w-3 h-3 shrink-0"
      fill={chipDotHex(label)}
      aria-hidden="true"
    >
      <path d={icon.path} />
    </svg>
  )
}
