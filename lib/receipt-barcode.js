export async function renderBarcodeSvg(value) {
  const { default: bwipjs } = await import("bwip-js");
  const text = String(value || "");
  return bwipjs.toSVG({
    bcid: "code128",
    text,
    scale: 2,
    height: 14,
    includetext: false,
  });
}
