const LABELS = {
  ar: ["المصدر", "الرموز", "البايت كود", "الآلة", "الخرج"],
  en: ["source", "tokens", "bytecode", "VM", "output"],
} as const;

const CAPTION = {
  ar: "المسار نفسه في الطرفية والمتصفح: المصدر يُحلَّل إلى رموز، ثم إلى بايت كود، ثم تنفّذه الآلة الافتراضية.",
  en: "The same path in a terminal and in the browser: source is parsed into tokens, compiled to bytecode, then executed by the VM.",
} as const;

// Static diagram with stepped CSS motion; the shape carries the meaning, so it
// reads even when animations are turned off.
export default function FlowDiagram({ locale }: { locale: "ar" | "en" }) {
  const labels = LABELS[locale];
  const step = 150;
  const width = 60;

  return (
    <figure className="flow" dir="ltr">
      <svg viewBox="0 0 760 130" role="img" aria-label={CAPTION[locale]}>
        <path className="flow__wire" d="M 60 65 H 700" />
        <path className="flow__pulse" d="M 60 65 H 700" />
        {labels.map((label, index) => {
          const x = 20 + index * step;
          return (
            <g
              key={label}
              className={`flow__node${index === 2 ? " is-live" : ""}`}
              transform={`translate(${x} 40)`}
              style={index === 2 ? undefined : { animationDelay: `${index * 220}ms` }}
            >
              <rect width={width + 80} height={50} />
              <text className="flow__idx" x="10" y="18">{`0${index + 1}`}</text>
              <text x="10" y="38">{label}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flow__caption">{CAPTION[locale]}</figcaption>
    </figure>
  );
}
