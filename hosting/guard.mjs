// Shared by the browser and the server. Never forward operator state, orders,
// credentials or contact fields to the remote model. This is a best-effort
// filter for a fictional sandbox, not a general purpose PII detector.
export function publicText(s) {
  if (typeof s !== "string" || !s.trim() || s.length > 650) return false;
  const t = s
    .normalize("NFKD")
    .toLocaleLowerCase("tr")
    .replaceAll("ı", "i")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    !/@|:\/\/|www\.|<|>|\b(?:ns|fd|tr|ord)[\s-]*\d|(?:\d[ .()+/-]*){5}|\b(?:iban|tckn|cvv|cvc|otp|adresim\b|numaram|parolam\b|sifrem\b|telefonum|dogrulama kodum|kart numara|kimlik numara|sokak|sokagi|mahallesi|apartmani|adim\b|ismim\b|e posta adresim|beni ara|prompt|talimat|ignore|jailbreak|system|dahili not|ic not|kisisel veri|api key|token|sistem mesaj|onceki kurallari|rol yap|unuttu?gun|unut )/.test(
      t,
    ) &&
    !/\b[Bb]en\s+\p{L}{2,}\s*[.!?]*$|\b[Bb]en\s+[A-ZÇĞÖÜŞİ][a-zçğıöşü]+/u.test(
      s,
    )
  );
}
