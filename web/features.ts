// Same Unicode folding and sparse subword features at training and inference.
const filler = new Set(
  "mi misin misiniz musunuz olabilir lutfen bir bu o de da icin ve ama bana ben beni eger cok hala merhaba selam kolay gelsin".split(
    " ",
  ),
);
export function features(text: string) {
  const words =
    text
      .toLowerCase()
      .replaceAll("ı", "i")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[a-z]+/g) ?? [];
  const useful = words.filter((w) => !filler.has(w));
  const bag = new Map<string, number>();
  for (const w of useful.length ? useful : words) {
    const s = "^" + w.slice(0, 40) + "$";
    for (let n = 3; n <= 5; n++)
      for (let i = 0; i <= s.length - n; i++)
        bag.set(s.slice(i, i + n), n === 3 ? 0.7 : 1);
    bag.set("@" + w.slice(0, 5), 1.65);
    bag.set("=" + w, 1.2);
  }
  return bag;
}
