import { useId } from "react";

export type Frame = {
  label: string;
  alt: string;
  mode: "top" | "side"; d: string; overlay?: string; flip?: boolean; pin?: Point; focus: number;
};

export type Point = [number,number];

// Both projections use the same 480-unit longitudinal scale. The overlap
// line is the outline of the first model, not an ideal shape for every nail.
const top = "M55 122 C55 64 93 34 167 33 C241 32 327 44 392 55 Q423 60 423 85 L423 158 Q423 182 392 187 C308 201 218 209 165 208 C93 207 55 179 55 122Z";
const beginning = "M54 144 Q63 126 103 110 C182 78 246 80 303 90";
const base = " L423 148 Q423 154 416 154 Q315 147 220 146 Q136 145 62 153 Q51 154 54 144Z";
const bottom = "M57 146 Q160 124 260 130 Q339 134 423 141 L423 156 H54Z";
type Props = { frame: Frame; pin?: Point; miss?: Point; overlay?: boolean };

export function Sample({frame, pin, miss, overlay}: Props) {
  const key = useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const ref = (id:string) => "url(#"+key+id+")";
  const above = frame.mode === "top";
  const contour = beginning + frame.d;
  const outline = above ? top : contour + base;
  const light = above ? frame.d : "";
  return <svg className="vs-art" viewBox="0 0 480 240" role="img" aria-label={frame.alt}
    xmlns="http://www.w3.org/2000/svg">
    <defs>
      <clipPath id={key+"cut"}><path d={outline}/></clipPath>
      <linearGradient id={key+"enamel"} x1="0" y1="0" x2=".03" y2="1">
        <stop stopColor="#a64f5a"/><stop offset=".045" stopColor="#cb7b80"/>
        <stop offset=".15" stopColor="#e89b9c"/><stop offset=".32" stopColor="#ffd1bf"/>
        <stop offset=".57" stopColor="#eca09e"/><stop offset=".83" stopColor="#c86577"/>
        <stop offset=".95" stopColor="#ac455c"/><stop offset="1" stopColor="#e49292"/>
      </linearGradient>
      <linearGradient id={key+"edge"}>
        <stop stopColor="#6e2035" stopOpacity=".54"/><stop offset=".05" stopColor="#702339" stopOpacity=".12"/>
        <stop offset=".3" stopColor="#ffd0b3" stopOpacity=".03"/><stop offset=".78" stopColor="#ffe2ce" stopOpacity=".15"/>
        <stop offset=".974" stopColor="#fff5e8" stopOpacity=".5"/><stop offset="1" stopColor="#be756e" stopOpacity=".28"/>
      </linearGradient>
      <linearGradient id={key+"sheen"}>
        <stop stopColor="#fff7e8" stopOpacity=".14"/><stop offset=".18" stopColor="white" stopOpacity=".98"/>
        <stop offset=".8" stopColor="#fffefa" stopOpacity=".98"/><stop offset="1" stopColor="#ffeccd" stopOpacity=".45"/>
      </linearGradient>
      <radialGradient id={key+"pearl"}>
        <stop stopColor="#ffead7" stopOpacity=".65"/><stop offset="1" stopColor="#ffcdb9" stopOpacity="0"/>
      </radialGradient>
      <filter x="-35%" y="-75%" width="180%" height="260%" id={key+"shadow"}>
        <feGaussianBlur stdDeviation="9"/>
      </filter>
      <filter x="-30%" y="-120%" width="170%" height="380%" id={key+"glow"}>
        <feGaussianBlur stdDeviation="3"/>
      </filter>
    </defs>
    <path d={outline} fill="#22101a" fillOpacity=".32" transform="translate(3 11)" filter={ref("shadow")}/>
    <path d={outline} fill={ref("enamel")} stroke="#9e5656" strokeWidth="1.1"/>
    <g clipPath={ref("cut")}>
      <ellipse cx="183" cy="95" rx="172" ry="80" fill={ref("pearl")}/>
      {above ? <>
        <path d="M82 153 Q139 189 385 158 Q403 157 405 160 C349 187 177 205 115 181 Q90 174 82 153Z" fill="#983253" opacity=".26" filter={ref("glow")}/>
        <path d="M74 92 Q82 54 151 44 Q120 49 100 66 Q82 78 74 92Z" fill="white" opacity=".54"/>
        <path d="M171 44 Q303 42 402 65 Q352 60 317 57 T171 44Z" fill="white" opacity=".3"/>
        <path d="M84 172 Q134 220 399 174 Q320 199 178 199 Q108 198 84 172Z" fill="#ffd4bd" opacity=".36"/>
        <path d="M415 71 Q410 125 416 170" stroke="#fff5d3" fill="none" strokeWidth="2.8" opacity=".55"/>
        <path d="M70 108 Q62 124 75 148 Q71 131 80 113 Q80 100 70 108" fill="#fee2d1" opacity=".67" filter={ref("glow")}/>
        <g transform={frame.flip ? "translate(0 240) scale(1 -1)" : undefined}>
          <path d={light} fill="white" opacity=".65" filter={ref("glow")}/>
          <path d={light} fill={ref("sheen")}/>
          <path d="M116 154 Q177 164 300 150 T386 150 Q248 177 138 161Z" fill="#ffe6d7" opacity=".25"/>
        </g>
      </> : <>
        <path d={bottom} fill="#efbcac"/>
        <path d="M54 149 Q155 123 272 131 Q353 136 423 141" fill="none" stroke="#934554" opacity=".73" strokeWidth="1.3"/>
        <path d={contour} stroke="#fff4de" strokeWidth="4" fill="none" transform="translate(0 8)" filter={ref("glow")}/>
        <path d={contour} stroke={ref("sheen")} strokeWidth="3.7" fill="none" transform="translate(0 8)"/>
        <path d={contour} stroke="#fff7e4" strokeWidth="1.8" fill="none" transform="translate(0 1.5)" opacity=".86"/>
        <path d="M115 117 Q214 85 321 109" fill="none" stroke="#fff8e9" opacity=".22" strokeWidth="3"/>
      </>}
      <path d={outline} fill={ref("edge")}/>
      <path d={outline} fill="none" stroke="#fff3d7" strokeWidth="4" strokeOpacity=".3"/>
    </g>
    {overlay && frame.overlay && <path d={beginning + frame.overlay} stroke="#512339" strokeWidth="2.8" strokeDasharray="7 5" fill="none"/>}
    {miss && <g transform={`translate(${miss.join(" ")})`}>
      <circle r="13" fill="#56253c" stroke="white" strokeWidth="2"/>
      <path d="M-4 -4 L4 4 M4 -4 L-4 4" stroke="white" strokeWidth="2" strokeLinecap="round"/>
    </g>}
    {pin && <g transform={`translate(${pin.join(" ")})`}>
      <circle r="31" fill="none" stroke="white" strokeWidth="6"/>
      <circle r="31" fill="none" stroke="#76243e" strokeWidth="3"/>
      <path d="M-37 0 H-25 M25 0 H37 M0 -37 V-25 M0 25 V37" stroke="#76243e" strokeWidth="3" strokeLinecap="round"/>
    </g>}
  </svg>;
}
