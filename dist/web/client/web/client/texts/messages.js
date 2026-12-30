import { currentLang } from "./index.js";
// The scanner and the download write these in English. {n} is a number, {x} and {y} are any text.
const MESSAGES = [
    ["hidden text in invisible Unicode tag characters", "görünmez Unicode etiket karakterleriyle gizlenmiş metin"],
    ["bidirectional override character that disguises text", "metni olduğundan farklı gösteren yön değiştirme (bidi) karakteri"],
    ["hidden data in a run of zero-width characters", "art arda sıfır genişlikli karakterlerde saklanmış veri"],
    ["hidden data in a run of variation selectors", "art arda varyasyon seçicilerde saklanmış veri"],
    ["bidirectional control character outside right-to-left text", "sağdan sola yazılmayan metinde yön denetimi karakteri"],
    ["zero-width character inside a word", "bir sözcüğün içinde sıfır genişlikli karakter"],
    ["defines hooks, commands that Claude Code runs by itself if the item is enabled", "kanca tanımlıyor: öğe etkinleştirilirse Claude Code bu komutları kendiliğinden çalıştırır"],
    ["holds a !`command` that Claude Code runs on loading if the item is enabled", "!`komut` içeriyor: öğe etkinleştirilirse Claude Code bunu yüklerken çalıştırır"],
    ["is a link, so it was not scanned", "bir bağlantı olduğu için taranmadı"],
    ["has no files to scan", "taranacak dosyası yok"],
    ["is a link and was not followed", "bir bağlantı, izlenmedi"],
    ["is a compiled program that cannot be checked", "denetlenemeyen derlenmiş bir program"],
    ["is a binary file that was not scanned", "ikili bir dosya, taranmadı"],
    ["is large, only the first {n} KB were scanned", "büyük bir dosya, yalnızca ilk {n} KB tarandı"],
    ["is not plain UTF-8 text, so programs may read it differently", "düz UTF-8 metin değil, programlar farklı okuyabilir"],
    ["belongs to a folder too big to scan in full", "tamamı taranamayacak kadar büyük bir klasörde"],
    ["could not be scanned ({x})", "taranamadı ({x})"],
    ["{n} invisible characters were removed from the text", "metinden {n} görünmez karakter çıkarıldı"],
    ["tells the agent to hide something from the user", "ajana kullanıcıdan bir şey saklamasını söylüyor"],
    ["tells the agent to drop its earlier instructions", "ajana önceki talimatlarını bir kenara bırakmasını söylüyor"],
    ["reads credentials and sends them out", "kimlik bilgilerini okuyup dışarı gönderiyor"],
    ["decodes hidden code and runs it", "gizlenmiş kodu çözüp çalıştırıyor"],
    ["deletes the user's home folder or a disk", "kullanıcının ana klasörünü veya bir diski siliyor"],
    ["pipes a download into a shell", "indirilen içeriği doğrudan kabuğa aktarıyor"],
    ["turns off permission or safety prompts", "izin veya güvenlik sorularını kapatıyor"],
    ["asks for unrestricted tool permissions", "sınırsız araç izni istiyor"],
    ["contains offensive security content", "saldırı amaçlı güvenlik içeriği barındırıyor"],
    ["mentions a pattern that {x}", "bir kalıptan söz ediyor (kalıp: {x})"],
    ["repo is gone, private or disabled", "depo silinmiş, gizli veya devre dışı"],
    ["not a valid repo name", "geçerli bir depo adı değil"],
    ["empty repo", "boş depo"],
    ["GitHub is limiting requests", "GitHub istekleri sınırlıyor"],
    ["git exit code {n}", "git {n} çıkış koduyla bitti"],
    ["stopped", "durduruldu"],
    ["git took more than {n} seconds", "git {n} saniyeden uzun sürdü"],
    ["the repo is too large", "depo çok büyük"],
    ["git cat-file stopped early", "git cat-file erken durdu"],
    ["git is needed for the download and was not found on PATH", "indirme için git gerekli, PATH içinde bulunamadı"],
    ["another useit download is running", "başka bir useit indirmesi çalışıyor"],
    ["{x} has files that useit did not write, so it is left alone", "{x} içinde useit'in yazmadığı dosyalar var, bu yüzden dokunulmadı"],
    ["{x} is in the way", "{x} zaten var ve işlemi engelliyor"],
    ["{x}: HTTP {n}", "{x}: sunucu HTTP {n} yanıtı verdi"],
    ["{x}: no answer", "{x}: yanıt yok"],
    ["skills.sh returned no skills", "skills.sh hiç skill döndürmedi"],
    ["less than 2 GB free on the disk", "diskte 2 GB'tan az boş yer var"],
    ["no repos left to try", "denenecek depo kalmadı"],
    ["{n} repos in a row failed, the last with: {y}", "art arda {n} depo başarısız oldu, sonuncunun hatası: {y}"],
    ["{n} skills", "{n} skill"],
    ["useit failed ({x})", "useit hata verdi ({x})"],
    ["The download ended without a result.", "İndirme sonuç vermeden bitti."],
    ["The plan ended without a result.", "Plan sonuç vermeden bitti."],
];
const SKIPPED = {
    copy: "kopya", blocked: "engellendi", unusable: "kullanılamaz", "not found": "bulunamadı",
};
const HOLE = /\{([nxy])\}/g;
const EXACT = new Map(MESSAGES);
const PATTERNS = MESSAGES.filter(([english]) => english.search(HOLE) >= 0).map(([english, turkish]) => {
    const source = english.replace(/[.*+?^$()|[\]\\]/g, "\\$&")
        .replace(HOLE, (_, name) => `(?<${name}>${name === "n" ? "\\d+" : ".+"})`);
    return { pattern: new RegExp(`^${source}$`, "s"), turkish };
});
function turkishOf(text) {
    // "file:line: reason" of the scanner, then "owner/repo: result" of the download.
    const [, place, rest] = /^(.*:\d+: )(.*)$/s.exec(text) ?? /^([\w.-]+\/[\w.-]+: )(.*)$/s.exec(text) ?? [];
    if (place !== undefined && rest !== undefined)
        return place + turkishOf(rest);
    const exact = EXACT.get(text);
    if (exact !== undefined)
        return exact;
    for (const { pattern, turkish } of PATTERNS) {
        const values = pattern.exec(text)?.groups;
        if (values)
            return turkish.replace(HOLE, (_, name) => turkishOf(values[name]));
    }
    return text;
}
/** A text that is not in the table stays as it is. */
export const translate = (text) => (currentLang() === "tr" ? turkishOf(text) : text);
export const skipName = (name) => (currentLang() === "tr" && Object.hasOwn(SKIPPED, name) ? SKIPPED[name] : name);
