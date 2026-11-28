import type { Product } from "@bridal-demo/core";

const palettes = [
  ["#e8e4dc", "#c5beb0", "#929780"], ["#e9dfd9", "#c8ada0", "#8d967c"],
  ["#e0e5df", "#a9b5a7", "#7d8978"], ["#e9dfd4", "#c1a68d", "#a29f83"],
  ["#e7e1d7", "#c1b196", "#919981"], ["#e2d9d3", "#baa799", "#7e8d80"],
  ["#e2e8e2", "#acbba8", "#849879"], ["#e8dedc", "#c3a9a7", "#9a9b83"]
];

export function dressArt(product: Product) {
  const [background, arch, leaf] = palettes[product.art % palettes.length];
  const ball = product.silhouette === "Ball gown";
  const slim = product.silhouette === "Sheath";
  const skirt = ball
    ? "M170 230 Q130 280 60 495 Q200 535 340 495 Q270 280 230 230Z"
    : slim
      ? "M170 230 Q155 330 155 500 Q200 518 245 500 Q245 330 230 230Z"
      : product.silhouette === "Fit & flare"
        ? "M170 230 Q155 300 178 365 L108 500 Q200 525 292 500 L222 365 Q245 300 230 230Z"
        : "M170 230 Q145 340 95 500 Q200 530 305 500 Q255 340 230 230Z";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 400 540" role="img">
<defs>
<linearGradient id="fabric"><stop stop-color="#f8f6ee"/><stop offset=".45" stop-color="#fffdf7"/><stop offset="1" stop-color="#dfdace"/></linearGradient>
<linearGradient id="light" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<pattern id="lace" width="19" height="22" patternUnits="userSpaceOnUse"><path d="M9 2Q1 8 9 14Q17 8 9 2M0 19L19 19" fill="none" stroke="#cec7b6" stroke-width=".6"/><circle cx="9" cy="8" r="2" fill="#ece6d8"/></pattern>
<filter id="shadow"><feDropShadow dx="3" dy="6" stdDeviation="7" flood-color="#776c5c" flood-opacity=".15"/></filter>
</defs>
<path fill="${background}" d="M0 0H400V540H0z"/>
<path d="M44 540V179a156 156 0 0 1 312 0v361" fill="${arch}" opacity=".57"/>
<path d="M65 540V184a135 135 0 0 1 270 0v356" fill="none" stroke="#fff" stroke-opacity=".22"/>
<path d="M0 463L400 431V540H0Z" fill="#d5cdbe" opacity=".6"/>
<path d="M325 465Q355 330 370 280M343 395Q306 376 328 344Q351 345 349 376M354 348Q382 317 389 340Q385 362 354 368M333 436Q297 420 309 396Q338 394 339 419" fill="${leaf}" opacity=".6"/>
<ellipse cx="204" cy="509" rx="122" ry="12" fill="#756a5c" opacity=".12"/>
<g filter="url(#shadow)">
<path d="M183 129L181 157Q150 157 136 192L117 265Q115 276 123 278Q130 278 133 267L153 216L169 188H231L247 216L267 267Q270 278 277 278Q285 276 283 265L264 192Q250 157 219 157L217 129" fill="#c6a48c"/>
<ellipse cx="200" cy="102" rx="27" ry="35" fill="#ceae96"/>
<path d="M173 107Q158 67 193 62Q230 56 230 100L221 119L220 86Q191 83 180 106Z" fill="#53483d"/>
<path d="${skirt}" fill="url(#fabric)" stroke="#d3ccbd" stroke-width=".7"/>
<path d="M169 166L181 155L199 181L219 155L231 166L230 231Q200 241 170 231Z" fill="url(#fabric)" stroke="#d3ccbd" stroke-width=".7"/>
<path d="M174 165L168 202M226 165L232 202" stroke="#fbf8ef" stroke-width="${product.art % 2 ? 4 : 9}" fill="none"/>
<path d="M181 242Q169 362 ${slim ? 174 : 149} 499M199 244V510M219 242Q231 362 ${slim ? 226 : 251} 499" stroke="#ccc5b7" fill="none" opacity=".4"/>
${product.fabric === "Lace" || product.fabric === "Tulle" ? `<path d="${skirt}" fill="url(#lace)" opacity=".6"/><path d="M169 166L181 155L199 181L219 155L231 166L230 231Q200 241 170 231Z" fill="url(#lace)" opacity=".7"/>` : ""}
<path d="M169 230Q200 238 231 230" fill="none" stroke="#fffdf7" stroke-width="4"/>
</g>
<path fill="url(#light)" d="M0 0H400V540H0z"/>
<path d="M20 24H46M20 24V50M354 516H380V490" stroke="#fff" stroke-opacity=".6" fill="none"/>
</svg>`;
}
